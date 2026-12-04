# Android 客户端

Nano Ledger 的 Android 客户端是一个轻量原生 WebView 容器，直接加载线上 Web 应用。服务端接口、页面结构、分类、流水和交互逻辑与浏览器访问完全一致。

## 当前配置

- 应用名称：`Nano Ledger`
- 包名：`com.nanodaemony.nanoledger`
- 默认地址：`http://8.137.39.155:8386`
- 最低 Android 版本：Android 7.0（API 24）
- 目标 SDK：Android API 37
- 登录状态：由 WebView Cookie 保存，应用内无需单独实现登录态
- 文本缩放：112%（只放大文字，不改变页面布局）

## 环境要求

本项目不需要 Flutter。只需要：

- JDK 17+
- Android SDK Platform 37+
- Android SDK Build Tools
- Android SDK Platform Tools（用于 `adb` 安装）

本机可通过 `android/local.properties` 指定 SDK：

```properties
sdk.dir=/opt/homebrew/share/android-commandlinetools
```

`android/local.properties` 是本机环境文件，已加入 `.gitignore`，不会提交。

## 构建

```bash
cd android

export JAVA_HOME=/opt/homebrew/opt/openjdk@17
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

./gradlew assembleDebug
./gradlew assembleRelease
```

产物：

```text
android/app/build/outputs/apk/debug/app-debug.apk
android/app/build/outputs/apk/release/app-release.apk
```

当前 release 使用 Android 调试签名，适合自己安装和内测分发；如果要上架应用商店，需要替换为正式签名配置。

## 修改服务器地址

默认服务器地址写在 `android/app/build.gradle`。构建时也可以临时覆盖：

```bash
./gradlew assembleRelease -PnanoLedgerServerUrl=http://example.com:8386
```

或使用环境变量：

```bash
NANO_LEDGER_SERVER_URL=http://example.com:8386 ./gradlew assembleRelease
```

如果换成其他 HTTP 域名或 IP，需要同步更新：

```text
android/app/src/main/res/xml/network_security_config.xml
```

生产环境建议改用 HTTPS，然后移除该地址的 cleartext 放行。

## 安装到 Android 设备

开启手机 USB 调试后：

```bash
cd android
adb devices
adb install -r app/build/outputs/apk/release/app-release.apk
```

卸载：

```bash
adb uninstall com.nanodaemony.nanoledger
```

## 行为说明

- 只加载同一服务器的页面。
- 外部链接交给系统浏览器打开。
- Android 返回键优先返回 WebView 上一页。
- 输入框弹出时使用 `adjustResize`，与浏览器页面行为一致。
- CSV 导出会交给系统 DownloadManager，保存到系统「下载」目录。
- WebView 禁用文件和内容协议访问，只访问远端应用。
- 只对当前服务器和本机开发地址放行 HTTP cleartext，其他域名默认仍按系统安全策略执行。

## 发版检查

每次更新 Android 容器时：

1. 在 `android/app/build.gradle` 中递增 `versionCode`，按需更新 `versionName`。
2. 执行 `./gradlew assembleRelease`。
3. 用 `aapt dump badging` 检查包名、版本和权限。
4. 用 `apksigner verify` 检查 APK 签名。
5. 安装到真机，验证登录、记账、分类管理和 CSV 导出。
