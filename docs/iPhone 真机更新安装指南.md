# 在 iPhone 上更新《三国小战场》

用 Mac 上的 Xcode 直接覆盖安装到自己的 iPhone 17。以下步骤适用于本项目，日常安装使用 Xcode 的运行按钮即可，跳过 Archive 和 TestFlight。

## 每次改完游戏后

1. 在 Mac 上打开「终端」，进入项目目录，再运行构建命令。下面以项目放在个人目录的 `code_area` 下为例。

   ```sh
   cd "$HOME/code_area/panda-world"
   npm run build:ios && npm run open:ios
   ```

   第一条 npm 命令会编译游戏，并把最新游戏文件同步到 iOS 工程。第二条会在编译成功后打开 Xcode。若提示找不到项目依赖，在项目目录运行 `npm ci`，完成后重试。若编译出现其他错误，先处理终端里第一条错误。

2. 用 USB 线连接 iPhone 17，解锁手机。如果手机询问是否信任这台电脑，点「信任」并输入手机密码。在 Xcode 顶栏选择 **App** 方案，然后点它右边的设备名称，在真机列表里选择自己的 iPhone。列表可能也有同名的 iPhone 17 模拟器，要选与 USB 连接的那台。
3. 在 Xcode 左上角点 **▶**，或按 **⌘R**。等编译与安装完成，手机会自动打开游戏。如果手机提示无法启动或显示设备锁定，解锁手机，然后再点一次 **▶**，也可以在 iPhone 主屏幕上打开《三国小战场》。

同一个签名团队和同一个应用标识下，覆盖安装通常保留游戏存档。想继续旧进度时，直接点运行，避免先从手机删除游戏。

## 首次安装或遇到签名提示

- **Xcode 登录账号**。打开 **Xcode → Settings → Accounts**，确认登录的是之前用于这款游戏的 Apple 账号。
- **检查工程签名**。在左侧点蓝色 **App** 工程，选中 **TARGETS → App → Signing & Capabilities**。勾选 **Automatically manage signing**，**Team** 选原先用于安装的团队，**Bundle Identifier** 保持 `com.pandaworld.sanguo`。项目已经配置了自动签名。如果出现 **Register Device**，点击后等 Xcode 完成注册。
- **开启开发者模式**。在 iPhone 打开「设置 → 隐私与安全性 → 开发者模式」，开启后按提示重启。重启解锁后，再确认一次开启。找不到该开关时，先接上 Mac，在 Xcode 中选择真机并尝试运行一次。平时用这个方式装的版本，运行时需要保持开发者模式开启。
- **信任开发者**。如果手机明确提示「不受信任的开发者」，打开「设置 → 通用 → VPN 与设备管理」，选择相应开发者并按手机提示信任，然后重新打开游戏。
- **Xcode 找不到真机**。先确认 Finder 侧栏能看到连接的 iPhone，在手机上完成信任，再回 Xcode 查看设备列表。若 Xcode 显示正在准备设备，等进度结束后再运行。
- **手机打开的还是旧版**。回终端重新执行上面的构建和同步命令。等命令成功，再回 Xcode 选择真机并按 **⌘R**。如果报应用标识或签名团队冲突，先恢复成原来的团队与标识，再重试覆盖安装。

[Apple 官方真机安装与签名指南](https://developer.apple.com/documentation/xcode/distributing-your-app-to-registered-devices/)
