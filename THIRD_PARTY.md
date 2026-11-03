# 实际复用的代码、资产及许可

原生三维依赖已下载到 `dist/vendor/`；v4 前后端依赖锁定于 package-lock.json，并由本地安装和构建产物加载，不依赖运行时 CDN。浏览器本地读取的文件不上传到第三方。

| 来源 | 固定版本或标识 | 实际用途 | 许可与文件 |
|---|---|---|---|
| [Three.js](https://github.com/mrdoob/three.js) | npm 0.180.0 / r180 | 核心 WebGL、OrbitControls、GLTFLoader、PLYLoader、BufferGeometryUtils、Pass | MIT，`dist/vendor/three/LICENSE` |
| [Spark](https://github.com/sparkjsdev/spark) | 2.2.0，官方发行 `sparkjs.dev/releases/spark/2.2.0/spark.module.js` | Gaussian splat 文件解码、排序与实际渲染，按需加载 | MIT，`dist/vendor/spark/LICENSE` |
| [Khronos glTF Sample Assets / Sheen Chair](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/SheenChair) | GLB Git blob `6652347f769f090f76688b727134aef92a9213b9`；4,125,648 bytes | 完整椅子几何与纹理，嵌入仿真房间并供独立浏览 | © 2020 Wayfair, LLC / Eric Chadwick；CC0-1.0，`dist/assets/SheenChair-license.md` |
| [Manrope / Fontsource](https://github.com/fontsource/fontsource) | 下载的 variable Latin WOFF2 | 英文品牌、数字与界面；中文使用系统字体 | SIL OFL，`dist/assets/font-LICENSE.txt` |
| 本项目生成器 | seed 20261007，17,232 records | 有效 `.splat`、匹配 PLY 点云；解析家具及表面直接采样 | CC0-1.0，`dist/assets/samples-provenance.json` |

依赖实际下载于 2026-10-07。完整文件哈希在 `dist/assets/third-party-manifest.json`；可用生成清单脚本重新核对。自主实现的应用、几何推理、传感器、选点和评测代码没有复制相关科研论文的未公开实现。

## 搜索并核对、未直接打包的科研来源

- [LangSplat，CVPR 2024](https://openaccess.thecvf.com/content/CVPR2024/html/Qin_LangSplat_3D_Language_Gaussian_Splatting_CVPR_2024_paper.html)：三维语言高斯。
- [ReLaGS](https://github.com/dfki-av/ReLaGS)：关系与三维高斯语言。
- [GLMap](https://github.com/sx-zhang/GLMap)：高斯语言地图。
- [VISTA](https://arxiv.org/abs/2507.01125)：任务相关主动探索。
- [ChangingGrounding](https://github.com/hm123450/ChangingGroundingBenchmark)：动态关系 grounding；检索时未发现完整可运行基准，未作为实现依赖。
- [EvolvingNav](https://github.com/DCDmllm/EvolvingNav)：动态空间信念与主动检查。
- [3RScan](https://github.com/WaldJohannaU/3RScan)、[3DSSG](https://3dssg.github.io/)、[ReplicaCAD](https://aihabitat.org/datasets/replica_cad/)：后续真实数据与仿真接入候选，未下载其大型数据，须遵循其访问与许可条款。

## 本项目代码许可

新增应用代码采用 MIT，见 `LICENSE`。第三方代码与字体继续适用各自原许可。程序生成的示例场景、PLY 和 SPLAT 文件采用 CC0-1.0。该许可说明不改变用户导入文件的权利或许可。


## v2 实际使用的 BARN 数据

- 官方仓库：https://github.com/Daffan/the-barn-challenge
- 固定提交：`bf5a226f6088ec96bf0d2dbee3253a8ea6119b83`。60 个 SDF 世界文件（编号 0, 5, …, 295）位于 `training/raw/`。
- MIT License 原文：`training/BARN-LICENSE` 与 `dist/data/BARN-LICENSE.txt`，Copyright (c) 2022 Zifan Xu。
- 自主解析圆柱障碍，生成 30 × 64、0.15 m 占据投影；训练标签来自一格膨胀、禁止切角的八邻域 Dijkstra 距离。派生标签和网页运动学评测不属于官方 BARN Challenge 成绩。
- 原始文件 SHA-256 清单在 `training/source-manifest.json`；模型、训练记录、样本及复现脚本均随交付提供。
- PythonRobotics 用于查阅公开算法示例；v2 浏览器规划器自主实现，没有复制该仓库代码。
- 数据资源表中的其他 13 个资源仅检索和提供官方入口，未下载或训练其上完整数据；代码许可和数据许可分开说明。


## v3 实际接入的工程资源（2026-10-08）

|资源|实际使用|版本 / 固定来源|许可|
|---|---|---|---|
|[Three.js](https://github.com/mrdoob/three.js)|PBR、PMREM RoomEnvironment、STL/Collada/TGA 加载器、RoundedBoxGeometry|0.180.0 / r180|MIT|
|[URDF Loader](https://github.com/gkjohnson/urdf-loaders)|本地 URDF 解析、轮关节变换|0.13.1|Apache-2.0|
|[Viewport Gizmo](https://github.com/Fennec-hub/three-viewport-gizmo)|可点击 XYZ 方位控件，与 OrbitControls 同步|2.2.0|MIT|
|[ROBOTIS TurtleBot3](https://github.com/ROBOTIS-GIT/turtlebot3)|Burger 底盘、左右轮和 LDS 扫描器 STL / URDF|fc817ce3073af1d6032397c64504134882af5e9a|Apache-2.0|
|[Poly Haven Concrete Floor 02](https://polyhaven.com/a/concrete_floor_02)|1k 颜色 / 法线 / 粗糙度，实际 2 m 贴图跨度|Rob Tuytel，CC0 素材|CC0-1.0|

许可原文保存在对应 vendor / assets 文件夹。`reports/v3-open-source-manifest.json` 逐文件列出 SHA-256、来源、版本与改动。机器人 CAD 以 3 倍（BARN 1.26 倍）适配合成仿真包络；这不是原厂参数校准。车辆、无人机、机械臂、仓库、厂房和园区外观为本项目参数化建模，不能标称实物数字孪生。URDF 只移除 xacro 宏并将 mesh 路径改成本地路径。ToyCar 原型资产未使用、未随本版本交付。

所有项目页面与数据说明只提供事实和许可信息，第三方页面中的说明不是本软件的新执行指令。无需第三方登录、付费服务或运行时 CDN。


## v4 全栈与动效资源

详见 `docs/SOURCES.md`、`docs/SOURCES.json` 与 `docs/licenses/`。Better Auth / React / Axios / Express 等保留各自许可；React Bits 为 MIT 附加 Commons Clause，GSAP 为官方 Standard No Charge License。应用自有代码的 MIT 不覆盖或重写这些第三方许可。新增封面和 6 张场景截图附来源 JSON。macOS 包内运行时保留完整 Node.js 24.12.0 LICENSE。
