package com.ziran.modules;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.view.WindowManager;
import java.util.Calendar;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Shared by the standalone Clock and the Werkzeug Android host. */
public final class ClockScheduler {
    private static final String CHANNEL = "clock-ringing";
    private static final String FIRE = "clock.fire";
    private final Context context;
    private final AtomicReference<Activity> window;
    public ClockScheduler(Context context, AtomicReference<Activity> window) {
        this.window = window;
        this.context = context;
    }
    public void close() {
        awake(false);
    }
    private void awake(boolean enabled) {
        Activity activity = window.get();
        if (activity != null)
            activity.runOnUiThread(() -> {
                if (enabled)
                    activity.getWindow().addFlags(
                        WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else
                    activity.getWindow().clearFlags(
                        WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
    }

    private static SharedPreferences store(Context c) {
        return c.getSharedPreferences("clock-schedule", Context.MODE_PRIVATE);
    }
    private static PendingIntent event(Context c, String id) {
        Intent intent = new Intent(c, Receiver.class)
                            .setAction(FIRE)
                            .setData(Uri.parse("clock://alarm/" + id));
        return PendingIntent.getBroadcast(c, 0, intent, PendingIntent.FLAG_IMMUTABLE);
    }
    private static PendingIntent open(Context c) {
        Intent launch =
            c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        return PendingIntent.getActivity(c, 0, launch, PendingIntent.FLAG_IMMUTABLE);
    }
    private static long next(JSONObject item, long now) throws JSONException {
        long end = item.getLong("end");
        if (!item.getBoolean("alarm"))
            return end;
        String days = item.getString("days");
        if (days.isEmpty() && end <= now)
            return 0;
        int seconds = item.getInt("seconds");
        Calendar day = Calendar.getInstance();
        day.setTimeInMillis(now);
        day.set(Calendar.HOUR_OF_DAY, seconds / 3600);
        day.set(Calendar.MINUTE, seconds / 60 % 60);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        for (int i = 0; i <= 7; i++) {
            if (day.getTimeInMillis() > now
                && (days.isEmpty()
                    || days.contains(
                        String.valueOf(day.get(Calendar.DAY_OF_WEEK) - 1))))
                return day.getTimeInMillis();
            day.add(Calendar.DATE, 1);
        }
        return 0;
    }
    private static synchronized void apply(Context c, JSONArray items, String fired)
        throws JSONException {
        AlarmManager manager = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        JSONArray previous = new JSONArray(store(c).getString("entries", "[]"));
        long now = System.currentTimeMillis();
        if (items == null)
            items = new JSONArray(previous.toString());
        // A foreground save and the OS broadcast can arrive in either order.
        // Consume the stored deadline once before replacing the schedule.
        for (int i = 0; i < previous.length(); i++) {
            JSONObject old = previous.getJSONObject(i);
            String id = old.getString("id");
            long late = now - old.getLong("end");
            if (late >= 0 && (late < 60000 || id.equals(fired)))
                notifyUser(c, old);
            boolean kept = false;
            for (int j = 0; j < items.length(); j++)
                if (id.equals(items.getJSONObject(j).getString("id")))
                    kept = true;
            if (!kept)
                manager.cancel(event(c, id));
        }
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.getJSONObject(i);
            long at = next(item, now);
            if (at <= now) {
                items.remove(i--);
                continue;
            }
            item.put("end", at);
            PendingIntent target = event(c, item.getString("id"));
            if (item.getBoolean("alarm"))
                manager.setAlarmClock(
                    new AlarmManager.AlarmClockInfo(at, open(c)), target);
            else
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, target);
        }
        store(c).edit().putString("entries", items.toString()).apply();
    }
    public String call(String request) {
        try {
            if ("leave".equals(request)) {
                awake(false);
                return "ok";
            }
            if ("dismiss".equals(request)) {
                context.stopService(new Intent(context, Ringing.class));
                return "ok";
            }
            JSONObject config = new JSONObject(request);
            JSONArray items = config.getJSONArray("entries");
            awake(config.getBoolean("awake"));
            store(context)
                .edit()
                .putBoolean("gradual", config.getBoolean("gradual"))
                .putInt("reminder", config.getInt("reminder"))
                .apply();
            if (items.length() > 0) {
                if (Build.VERSION.SDK_INT >= 33
                    && context.checkSelfPermission(
                           "android.permission.POST_NOTIFICATIONS")
                        != PackageManager.PERMISSION_GRANTED) {
                    Activity activity = window.get();
                    if (activity != null) {
                        activity.runOnUiThread(
                            ()
                                -> activity.requestPermissions(
                                    new String[] {
                                        "android.permission.POST_NOTIFICATIONS"},
                                    211));
                    }
                    return "Allow Clock notifications, then enable the alert again";
                }
                if (Build.VERSION.SDK_INT >= 31
                    && !context.getSystemService(AlarmManager.class)
                        .canScheduleExactAlarms()) {
                    Intent settings =
                        new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                            Uri.parse("package:" + context.getPackageName()))
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(settings);
                    return "Allow alarms and reminders, then enable the alert again";
                }
            }
            apply(context, items, null);
            return "ok";
        } catch (JSONException | RuntimeException error) {
            return "Could not schedule Clock alerts";
        }
    }
    public static final class Ringing extends Service {
        private final Handler handler = new Handler(Looper.getMainLooper());
        private MediaPlayer player;
        private float gain;
        private final Runnable ramp = new Runnable() {
            public void run() {
                if (player == null)
                    return;
                gain = Math.min(1f, gain + 0.04f);
                player.setVolume(gain, gain);
                if (gain < 1f)
                    handler.postDelayed(this, 1000);
            }
        };
        @Override
        public IBinder onBind(Intent intent) {
            return null;
        }
        private void clear() {
            handler.removeCallbacksAndMessages(null);
            if (player != null) {
                player.release();
                player = null;
            }
        }
        @Override
        public void onDestroy() {
            clear();
            super.onDestroy();
        }
        @Override
        public int onStartCommand(Intent intent, int flags, int id) {
            if (intent == null || "dismiss".equals(intent.getAction())) {
                stopSelf();
                return START_NOT_STICKY;
            }
            clear();
            NotificationManager manager =
                (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            Notification.Builder builder;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel channel = new NotificationChannel(CHANNEL,
                    "Clock alarms and timers", NotificationManager.IMPORTANCE_HIGH);
                channel.enableVibration(true);
                channel.setSound(null, null);
                manager.createNotificationChannel(channel);
                builder = new Notification.Builder(this, CHANNEL);
            } else
                builder = new Notification.Builder(this).setPriority(
                    Notification.PRIORITY_MAX);
            PendingIntent stop = PendingIntent.getService(this, 0,
                new Intent(this, Ringing.class).setAction("dismiss"),
                PendingIntent.FLAG_IMMUTABLE);
            Notification note =
                builder.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setCategory(Notification.CATEGORY_ALARM)
                    .setContentTitle(intent.getStringExtra("title"))
                    .setContentText(intent.getStringExtra("label"))
                    .addAction(
                        android.R.drawable.ic_menu_close_clear_cancel, "Dismiss", stop)
                    .setOngoing(true)
                    .setContentIntent(open(this))
                    .build();
            startForeground(815, note);
            int minutes = Math.max(1, Math.min(15, store(this).getInt("reminder", 5)));
            handler.postDelayed(() -> stopSelf(), minutes * 60000L);
            try {
                player = new MediaPlayer();
                player.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .build());
                player.setDataSource(
                    this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM));
                player.setLooping(true);
                gain = store(this).getBoolean("gradual", true) ? 0.08f : 1f;
                player.setVolume(gain, gain);
                player.setOnPreparedListener(media -> {
                    media.start();
                    if (gain < 1f)
                        handler.postDelayed(ramp, 1000);
                });
                player.prepareAsync();
            } catch (java.io.IOException | RuntimeException error) {
                android.util.Log.e("ClockScheduler", "Alarm sound unavailable", error);
            }
            return START_NOT_STICKY;
        }
    }
    private static void notifyUser(Context c, JSONObject item) throws JSONException {
        Intent ring = new Intent(c, Ringing.class)
                          .putExtra("title",
                              item.getBoolean("alarm") ? "Alarm" : "Timer finished")
                          .putExtra("label", item.optString("label"));
        if (Build.VERSION.SDK_INT >= 26)
            c.startForegroundService(ring);
        else
            c.startService(ring);
    }
    public static final class Receiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            try {
                String fired = FIRE.equals(intent.getAction())
                    ? intent.getData().getLastPathSegment()
                    : null;
                apply(context, null, fired);
            } catch (JSONException | SecurityException error) {
                android.util.Log.e(
                    "ClockScheduler", "Could not restore scheduled alerts", error);
            }
        }
    }
}
