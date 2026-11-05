# RelVerify3D 4.2 — 工业空间 AI Agent 仿真与评测平台

面向空间任务的本地全栈研究工作台：配置米制三维场景，运行任务规划与运动学仿真，复核空间关系，保存轨迹与证据，再进行同条件实验比较。

> 当前 Agent 由环境模型、规划算法、状态机和约束检查驱动。空间关系复核与移动任务是两个独立实验模块；统一证据—行动闭环、大模型决策和真实感知属于后续研究。

[![系统总览](docs/media/system-overview.png)](docs/media/system-overview.png)

[系统与 Agent 原理](docs/AI_AGENT_OVERVIEW.md) · [使用手册](docs/使用手册.md) · [API 文档](docs/API.md) · [开源来源](docs/SOURCES.md) · [完整运行包](https://github.com/yengh350-dev/RelVerify3D/releases/tag/v4.2.0)

介绍图由内置 imagegen 根据当前系统资料和界面参考排版合成，原始提示词与生成记录保存在 `docs/media/`；运行画面见下方截图。

## 底层整体架构

按当前 v4.2 源码绘制，展示浏览器、API 与权限、Worker 任务队列、运动与关系复核引擎、数据存储、离线训练和测试隔离之间的调用关系。图中区分当前实现与后续扩展。

[![RelVerify3D 底层整体架构](docs/media/system-architecture.png)](docs/media/system-architecture.png)

[查看高清 PNG（3600 × 3450）](docs/media/system-architecture.png) · [下载可编辑 SVG](docs/media/system-architecture.svg)

## 安装与运行

### 从源码启动

先安装 Node.js ≥22.13（当前版本使用 Node 24.12 验证），然后：

```sh
git clone https://github.com/yengh350-dev/RelVerify3D.git
cd RelVerify3D
npm ci --legacy-peer-deps
npm start
```

打开 `http://localhost:4390`，点击“直接进入测试”即可使用独立本机测试空间。首次正式使用可创建管理员，没有预置通用密码。仓库已包含构建后的网页；修改前端后运行 `npm run build`。

### 完整 macOS 运行包

前往 [Releases](https://github.com/yengh350-dev/RelVerify3D/releases/tag/v4.2.0) 下载 `RelVerify3D-v4.2.0-macOS.zip`。它包含本仓库内容、已安装 npm 依赖、macOS 通用 Node 运行时和介绍图片。解压后双击“启动软件.command”。Windows/Linux 使用源码安装方式，按目标系统重新安装依赖。

源码仓库不重复提交可安装的 `node_modules` 和大型 Node 可执行文件，这些文件完整保存在 Release 运行包中。账号数据库、密钥和个人上传内容不随仓库或安装包上传。

## 实际运行画面

| 工业仓储 | 加工车间 | 机械臂工位 |
|---|---|---|
| ![仓储工作区](docs/media/warehouse-overview.png) | ![加工车间](docs/media/factory-onsite.png) | ![精密工位](docs/media/workcell-overview.png) |


这是在 v3 的三维与科研引擎基础上重建的本地全栈平台。项目、场景配置、资产、服务端仿真、空间关系复核、轨迹回放、实验比较、真实训练记录、成员权限和审计连接在同一个工作空间中。

## 开始使用

1. 安装 **Node.js 22.13+**（本次在 Node 24.12 测试）。
2. macOS 双击 `启动软件.command`；Windows 双击 `启动软件.bat`。终端也可以运行 `npm start`。
3. 打开 `http://localhost:4390`，点击“直接进入测试”即可免密码体验独立测试空间。正式使用可展开账号入口，首次访问创建管理员；没有预置通用密码。
4. 进入总览后，可点击 **导入示例研究**：创建三个项目，并真正运行五次服务端实验。示例不是手写指标。
5. 或创建自己的项目 → 场景与任务 → 三维仿真 → 保存配置 / 提交服务端实验 → 实验记录 → 三维回放 / 导出。

首次缺少依赖时，启动器使用 `package-lock.json` 安装运行依赖。保持启动终端打开；Ctrl+C 停止服务。ZIP 不含个人数据库、认证密钥和测试账号。

## 4.2：工业空间与可执行任务布局

- 仓储扩展到 **42 × 30 m**：18 处规划障碍、5 个任务，覆盖收发货、十组高位货架、包装、输送和充电区域。
- 加工车间扩展到 **44 × 32 m**：16 处规划障碍、5 个任务，覆盖六组加工单元、线边输送、检验和物料缓存。
- 钢柱、桁架、围护板、采光带、照明器具、桥架、消防设施、装卸坪与货厢组成完整工业建筑；设备包含观察窗、内部工作台、控制面板、螺栓、托盘、周转箱、缠绕膜和物料标签。
- 精密工位增加台面孔阵列、夹具标线、工具柜、操作面板、急停外观、气电管线与安全围护。工业 AMR 和穿戴防护用品的动态人员具有统一尺度。
- **现场视角**进入场地内部；先聚焦三维画布后用 WASD / 方向键平移，Shift 增大步长。**建筑剖切**隐藏屋面及相机近侧墙，**展开全屏**集中查看。总览/窄屏默认短任务编号，详细名称仍在任务列表与选中信息中。
- 新仓储/工厂配置默认使用 `industrial-v1`；历史配置缺省为 `legacy`。在“场景布局”切换新版，或使用 `/simulate?domain=warehouse&fresh=1` 新建工业任务；不会重写旧实验结果。

本轮 **95 项自动化测试通过**。新场景的机器人动态人员任务和无人机静态任务均完成 5/5 目标，记录包含配置、引擎哈希与实际轨迹，见 `reports/v4.2-industrial-execution.json`；详细边界见 `reports/v4.2-scene-audit.md`。

上述是参数化工业场景与已知包络上的运动学仿真，**不是实厂扫描、实机 CAD 标定或物理数字孪生**。建筑与场外设施位于导航域之外，屋面位于飞行边界之上；精密工位的新增设施只是外观上下文，机械臂接触/自碰撞仍未建模。

## 4.1：让一次实验有完整依据

- 总览按“项目 → 配置 → 执行 → 结论”提示下一步，显示当前项目最近结果和可继续配置。
- 三维工作区自动保留本机草稿；保存原配置使用“保存修改”，保留另一份使用“另存为”。没有项目时可在工作区创建后继续保存，不必重新编辑。
- “提交策略对照”固定场景、设备、任务点与约束，只改变排序策略，后台真实运行 3 种策略（BARN 为 4 种）。车辆和机械臂不提供不适用的排序批处理。
- 结果首先核查任务完成与已建模间距，不把后台计算结束当成任务成功；不同条件、失败任务和缺少证据的历史结果不参与性能排名。
- 新结果保存引擎源码、碰撞几何指纹和计量版本；完整累计候选路径搜索成本。历史结果不重写，旧计量不与新计量混排。
- 实验列表按项目和名称在服务端筛选并分页；修复取消竞态、示例无法重建及短暂数据库写锁竞争。

功能、价值与限制逐项见 `reports/v4.1-functional-audit.md`。自动化验证见 `reports/v4.1-full-test.log`，浏览器验证见 `reports/v4.1-ui/`。复现新计量下的三种默认仓储策略和三类关系场景：`node tests/research-evidence-benchmark.mjs`，输出 `reports/v4.1-evidence-benchmark.json`。这些是受控合成/运动学实验，不能替代真实感知、物理精度或论文新颖性验证。

## 已实现

- React + TypeScript + Vite；Axios 统一请求实例、错误和二进制导出。
- Express + SQLite/WAL；独立认证、数据存储、任务队列和 worker 模块。
- Better Auth 邮箱密码认证、HttpOnly / SameSite 会话、修改密码并撤销其他会话。
- 管理员、研究成员、只读成员；项目成员的查看/编辑权限；所有访问在服务端检查。
- 项目 CRUD，场景配置保存/读取/删除，按项目上传/预览/下载/删除资产。
- GLB / PLY / SPLAT / JSON 文件头或内容校验，40 MB 上限，随机文件名和 SHA-256。
- 服务端仿真队列、最多两名 worker、结果持久化、任务取消、重启中断记录。
- 六类场景、四种设备；三维测距、米制网格、实体尺寸、坐标、航向、关节、规划包络。
- 服务端轨迹回放、速度图、事件日志、2–4 次实验对照和完整 JSON 导出。
- 空间关系复核：中英确定性解析、地图变化、策略/预算、模拟观察、信念更新、服务端完整回合保存。
- 数据与模型：14 个分类官方资源，BARN 实际下载与 CPU 训练证据；目录状态不冒充训练。
- 工作空间设置、账号创建、角色修改/会话撤销、审计导出、搜索和移动导航。
- 固定提交 React Bits 组件，Anime.js 品牌动态；减少动画设置与静态降级。

## 研究改进

新增有向规划成本矩阵 + Held–Karp 开放任务序列优化，最多 8 个目标点。在给定边成本矩阵上求最优顺序，每段执行仍重新检查约束。车辆与机械臂不套用方向无关的点间排序模型。

`reports/v4-ordering-benchmark.json` 和 `tests/ordering-benchmark.mjs` 提供 24 个固定种子的四任务仓储对照。静态规划成本与实际控制执行路程分开统计。原有 A* / 动态窗口 / Hybrid A* / IK-FK 和 BARN 成本模型保留。

## 验证与开发

```sh
npm ci --legacy-peer-deps
npm run build
npx tsc --noEmit
npm test
node tests/ordering-benchmark.mjs
npm run dev
```

`npm test` 包含独立临时数据库上的 API / 权限 / 上传 / worker / 关系复核测试以及原有几何和运动检查。`npm run dev` 使用相同后端和 Vite 中间件。训练需 Python + NumPy，运行 `npm run train`。

## 数据与边界

私有数据存于 `storage/`：SQLite 数据库、唯一认证密钥和上传文件。备份时停止服务并复制整个 storage 目录；请勿公开该目录。默认仅监听本机，公网部署步骤见 `docs/DEPLOYMENT.md`。

当前是已知几何上的确定性运动学仿真。机械臂接触/自碰撞、无人机气动、真实传感器及硬件控制未建模。资产原生单位未自动标定。3DGS 样例是真实高斯格式的程序生成资产，不是照片训练成果；关系解析和关联不使用真实 VLM。新增任务排序是工程算法改进，不自动构成论文新颖性证明。

详情见 `docs/使用手册.md`、`docs/API.md`、`docs/openapi.json`、`docs/SOURCES.md` 和 `THIRD_PARTY.md`。v3 文档保留为历史记录，以本 README 和 v4 文档为准。


macOS 完整交付包包含 Node.js 24.12.0 通用运行时和锁定依赖，双击启动时优先使用包内运行时。Windows/Linux 需要自行安装 Node.js ≥22.13，并按锁文件安装对应平台依赖。包内 macOS 原生构建依赖只验证了当前 Mac。


本次完整交付与适用边界见 reports/v4-VALIDATION.md。从包内 Node 和空数据目录启动的实际验证见 reports/v4-package-smoke.json。V2_GUIDE.md、V3_GUIDE.md、DESIGN.v2.md 和带 v2/v3 的报告保留为历史复现记录，当前入口与操作以本 README、docs/使用手册.md 和新版 DESIGN.md 为准。
