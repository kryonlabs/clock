#include "android.h"

static ZxValue call(ZxRuntime *r, void *state, ZxValue request) {
  return zx_java_call(r, state, request);
}

void zx_clock_prepare(ZxRuntime *r, void *platform) {
  zx_register_service(
      r, "clock", call,
      zx_java_window_service(platform, "com/ziran/modules/ClockScheduler"),
      zx_java_dispose);
}
