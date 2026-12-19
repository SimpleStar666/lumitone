# LumiTone 拾光调色

<p align="center">
  <img src="docs/screenshots/home.png" alt="LumiTone 拾光调色首页" width="100%" />
</p>

<p align="center">
  <strong>好照片的颜色，不该被会员拦住。</strong><br />
  完全本地运行的照片自动调色工具 · Windows 桌面端 / Android APK / 网页版
</p>

LumiTone 是一款原创实现的照片调色软件：打开照片后自动分析画面并完成一键校色；内置 60 款风格（智能调色、原图与 58 款原创配方），分布在 13 个分类里，每张缩略图都用你自己的照片实时渲染；还可以上传或拖入一张参考图，把它的影调、冷暖与色彩分布迁移到当前照片上。所有计算都在本机完成，不登录、不联网、无水印、没有会员限制。

## 下载安装

前往 [GitHub Releases](https://github.com/SimpleStar666/lumitone/releases/latest) 下载对应版本：

| 平台 | 文件名 | 适用环境 | 说明 |
| --- | --- | --- | --- |
| Windows 安装版 | `LumiTone-Setup-1.1.0-x64.exe` | Windows 10 / 11 x64 | 向导式安装，可选安装目录（建议装在 D 盘），创建桌面与开始菜单快捷方式 |
| Windows 便携版 | `LumiTone-Portable-1.1.0-x64.exe` | Windows 10 / 11 x64 | 免安装单文件，双击即用 |
| Android | `LumiTone-1.1.0.apk` | Android 8.0（API 26）及以上 | 约 4.3 MB，自签名发布包；安装时需允许「安装未知来源应用」 |

> 首次安装 v1.1.0 可覆盖/替代 v1.0.0；旧版本仍保留在 Releases 的 v1.0.0 页面。Windows 版本暂未配置商业代码签名证书，首次运行时 SmartScreen 可能提示「已保护你的电脑」，点击「更多信息 → 仍要运行」即可。

### v1.1.0 更新

- **修复无法返回首页**：编辑器顶栏新增「首页」按钮，点击左上角 LumiTone 标识也能返回；浏览器后退（`Alt + ←`）和 Android 系统返回键同样从编辑器回到首页，不再需要重开软件；返回时会完整清理当前照片、缩略图、参考图和精修状态，并取消尚未完成的异步任务。
- **风格库从 30 款扩充到 60 款**：新增 30 款原创配方，并新增「质感、美食、梦幻、千禧、油画」5 个分类；「千禧 CCD」归入千禧、「复古油画」归入油画；「推荐」更新为 12 款精选。风格分类参考了醒图等主流修图 App 的常见题材划分，配方与命名全部为本项目原创，不包含任何第三方滤镜数据或素材。
- 移动端顶栏重新排版，新增「首页」按钮后仍无横向溢出；文档截图、README 与 E2E 回归测试同步更新。

## 功能特性

- **一键智能调色**：自动分析曝光、白平衡、反差、饱和度、清晰度与偏色，给出克制的修正量，让欠曝、发灰、偏色的照片先回到正常起点。
- **60 款风格配方**：13 个分类——推荐（12 款）、日常、人像、质感、胶片、电影、风景、氛围、美食、梦幻、千禧、油画、黑白；涵盖高级灰、柔光奶油、黑金质感、暖调人像卷、钨丝夜色、直闪夜拍、千禧果冻、拍立得奶白、印象派花园、深夜食堂等多样风格；每张缩略图都基于当前照片在后台线程实时渲染，点选即所见；风格强度 0–100% 可调。
- **随时返回首页**：桌面端与移动端顶栏都有「首页」按钮，点击左上角 Logo 也可返回；支持浏览器后退与 Android 系统返回键。返回首页会清空当前编辑现场，方便直接换下一张照片。
- **参考图取色**：上传、拖入或选择内置示例参考图，软件会分析其明暗影调、色温冷暖、三区色彩与主色板，生成 3D LUT 并迁移到你的照片上；只迁移颜色风格，不替换照片内容，参考强度 0–100% 可调。
- **手动精修**：光效（曝光 / 对比度 / 高光 / 阴影）、色彩（色温 / 色调 / 饱和度 / 自然饱和）、质感（褪色 / 清晰度 / 锐化 / 颗粒 / 暗角）共 13 项调节，叠加在当前风格或参考图之上，随时一键复位。
- **原图 / 调色后分屏对比**：一键开启分割线对比，拖动分割线细看变化；快捷键 `C`，`Esc` 关闭弹窗。
- **原始分辨率导出**：导出时按原图分辨率重新调色，可选 JPG（画质 80–100%，默认 92%）或无损 PNG；Windows 端调用系统保存对话框，Android 端保存到相册 `Pictures/LumiTone`，网页端直接下载。
- **本地隐私**：无账号、无网络请求、无上传、无水印；Windows / Android / 网页版共用同一套纯 JavaScript 调色引擎，不依赖任何图像服务。

## 界面截图

| 桌面端编辑器 | 分屏对比 |
| --- | --- |
| ![桌面端编辑器](docs/screenshots/editor.png) | ![分屏对比](docs/screenshots/compare.png) |

| 参考图取色 | 手动精修与导出 |
| --- | --- |
| ![参考图取色](docs/screenshots/reference.png) | ![导出弹窗](docs/screenshots/export.png) |

| 移动端首页 | 移动端编辑器 |
| --- | --- |
| <img src="docs/screenshots/mobile-home.png" width="300" alt="移动端首页" /> | <img src="docs/screenshots/mobile-editor.png" width="300" alt="移动端编辑器" /> |

## 本地开发

环境要求：Node.js ≥ 20.19、npm ≥ 10。

```bash
npm install          # 安装依赖（npm workspaces）

npm run dev          # 启动 Web 开发服务器 http://127.0.0.1:5173
npm test             # 运行核心调色引擎单元测试（11 项）
npm run build        # 构建 Web 产物到 apps/web/dist
npm run test:e2e     # 端到端回归测试（自动启动预览服务 + Edge/Chrome）
```

- `npm run test:e2e` 使用 `playwright-core` 驱动本机已安装的 Edge / Chrome（可用环境变量 `BROWSER_PATH` 指定浏览器路径），自动验证桌面端（1440×900）与移动端（390×844）的样张载入、60 款风格与 13 个分类切换、分屏拖动、参考图取色、手动精修、JPG / PNG 导出、快捷键，以及「首页」按钮与历史后退返回首页。
- 如果安装后 Electron 运行时未就绪（国内网络环境），可执行：
  `set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ && node node_modules/electron/install.js`

## 构建打包

### Windows 桌面端（Electron 45 + electron-builder 26）

```bash
npm run build                                  # 先构建 Web 产物
npm run build:win                              # NSIS 安装包 → release/win/LumiTone-Setup-1.1.0-x64.exe
npm run dist:portable -w @lumitone/desktop     # 便携版 → release/win/LumiTone-Portable-1.1.0-x64.exe
```

Electron 壳通过自定义安全协议 `app://lumitone/` 提供打包后的 Web 资源（ES Module 与 Web Worker 均可正常工作），导出时通过 preload + IPC 调用原生保存对话框。国内网络可先设置 `ELECTRON_MIRROR` 与 `ELECTRON_BUILDER_BINARIES_MIRROR` 指向 npmmirror 镜像。

### Android APK（不用 Gradle / AndroidX）

Android 端是一个轻量原生 WebView 壳：Web 产物被放进 `assets/www`，通过本地虚拟域名 `https://appassets.androidplatform.net/` 提供；选图使用系统文件选择器；导出在 Android 10+ 通过 MediaStore 写入 `Pictures/LumiTone`，Android 8/9 写入应用专属图片目录；不申请任何危险权限。

构建需要 JDK 17+ 与 Android SDK（`platforms;android-35`、`build-tools;35.0.0`）：

```bash
# 如尚未安装 SDK 组件：
sdkmanager "platforms;android-35" "build-tools;35.0.0"

# 构建（脚本会自动检测 JAVA_HOME / ANDROID_SDK_ROOT，并支持默认的 D:\AndroidBuild 路径）
npm run build:android        # 产物 → release/android/LumiTone-1.1.0.apk
```

构建流程：同步 `apps/web/dist` → `aapt2 compile/link` → `javac` → `d8` → 写入 `classes.dex` → `zipalign` → `apksigner` 签名并校验。首次构建会在 `android/keystore/` 下生成自签名发布密钥（已加入 `.gitignore`，请自行备份；后续升级需使用同一密钥签名）。

### 一键全流程

```bash
npm run build:all    # Web 构建 → Windows 安装包 → Android APK
```

## 技术架构

```text
packages/core/       纯 JavaScript 调色引擎（零依赖，主线程 / Web Worker / Node / Electron / Android 共用）
  src/color.js       sRGB / 线性光 / Lab 转换与色彩工具
  src/params.js      参数定义、叠加与归一化（UI 统一 -100..100 口径）
  src/presets.js     60 款风格（58 款配方 + 智能调色 + 原图）与 13 个分类元数据
  src/analyze.js     图像特征分析、智能调色建议与风格描述
  src/reference.js   参考图特征分析 + 21³ 3D LUT 色调迁移
  src/engine.js      调色管线与像素处理入口
apps/web/            React 19 + Vite 8 共用界面：桌面三栏布局 / 移动底部三 Tab
  src/worker/        调色 Web Worker（分析、缩略图、实时预览、导出重算）
apps/desktop/        Electron 45 桌面端：app:// 协议、无边框顶栏、原生保存对话框
android/             原生 WebView 壳：本地虚拟域名、系统选图、MediaStore 相册保存
scripts/             素材整理、Android 构建脚本、E2E 回归测试
```

**调色管线**：线性光白平衡与曝光 → 4096 级影调 LUT（高光 / 阴影 / 黑白位 / 对比度 / 褪色）→ HSL 全局饱和、自然饱和与 8 色相带微调 → 分离色调 → 清晰度 / 锐化 → 暗角 → 确定性胶片颗粒。当全部参数为 0 时，输出与原图逐像素一致。

**参考图迁移**：在 Lab 空间统计目标图与参考图的亮度分位、暗 / 中 / 高光三区的色度均值与方差、主色调色板与近中性偏色，构建 21×21×21 的三维查找表（3D LUT），应用时三线性插值并与原图按强度混合；Worker 会缓存同一组目标图与参考图的 LUT。

**智能调色**：由亮度中位数估算曝光修正，由低彩度近中性像素估算色温 / 色调偏移，再结合分位数与彩度分布计算对比度、高光回收、阴影、自然饱和、清晰度与锐化建议。

**性能与内存**：编辑预览最长边 1600px 并在 Web Worker 中异步计算；风格缩略图基于 220px 小图一次性渲染；导出时按原分辨率重新调色并编码，长边上限为 6000px（Android 为 5000px）以保护设备内存。

## 已知限制

- Windows 安装包与便携版未做代码签名，SmartScreen 可能提示；不影响功能与本地隐私。
- Android APK 为自签名发布包（APK Signature Scheme v2 / v3），已完成构建与静态校验（清单、签名、assets 完整性），但尚未在实体真机上实测；如遇到机型或系统版本兼容问题欢迎提交 Issue。
- 颜色计算基于 sRGB，不读取也不写入 ICC 配置文件；HEIC / AVIF 等格式能否导入取决于系统浏览器的解码能力。
- 参考图取色是基于统计特征与 3D LUT 的色彩风格迁移，不会重绘或替换照片内容。
- 仓库内置的示例照片、参考图与图标为项目原创示意素材（AI 辅助生成后整理），仅用于演示功能。

## 许可证

[MIT](LICENSE) © 2026 SimpleStar666