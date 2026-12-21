ZIRAN ?= ../../ziran/ziran
BUILD_DIR ?= $(CURDIR)/build
.PHONY: all check linux android web
all:
	mkdir -p $(BUILD_DIR)
	$(ZIRAN) build src/app.tsx --target zx -o $(BUILD_DIR)/clock.zx
check:
	$(ZIRAN) check src/app.tsx
	$(ZIRAN) check src/guest.tsx
	$(ZIRAN) check src/android.tsx
linux: all
	mkdir -p $(BUILD_DIR)
	$(ZIRAN) package $(BUILD_DIR)/clock.zx --sdk-from src/app.tsx -o $(BUILD_DIR)/linux
web: all
	$(ZIRAN) build $(BUILD_DIR)/clock.zx --sdk-from src/app.tsx --target web -o $(BUILD_DIR)/clock-web
android: all
	ZIRAN_ANDROID_APK=$(BUILD_DIR)/clock.apk \
	ZIRAN_ANDROID_PACKAGE=org.kryonlabs.clock \
	ZIRAN_ANDROID_MANIFEST=$(CURDIR)/packaging/android/AndroidManifest.xml \
	../../ziran/android/build.sh build $(BUILD_DIR)/clock.zx
