# RelVerify3D 4.15 · 工业空间仿真与班次验收

一台搬运设备能否在规定班次内完成订单？RelVerify3D 让集成工程师在三维场景中验证路线和工位交接，让班组长用现场台账核对班前预测，让项目负责人从一次交付缺口追到具体班次、原始工单和修订依据。

[![RelVerify3D 平台总览](docs/media/v4.15-platform-overview.png)](docs/media/v4.15-platform-overview.png)

[现场试点与计件口径](docs/INDUSTRIAL_PILOT.md) · [Agent 与仿真原理](docs/AI_AGENT_OVERVIEW.md) · [API 文档](docs/API.md) · [验收单 PDF 样张](reports/v4.14-ui/corrected-acceptance.pdf)

## 在本机运行

macOS 可直接下载完整运行包，解压后双击 `启动软件.command`。[4.15.0 下载与 SHA-256 校验](https://github.com/yengh350-dev/RelVerify3D/releases/tag/v4.15.0)

从源码运行时，使用 Node.js 22.13 或更高版本。4.15.0 已在 Node.js 24.12.0 上验证。

```sh
git clone https://github.com/yengh350-dev/RelVerify3D.git
cd RelVerify3D
npm ci --legacy-peer-deps
npm start
```

打开 [本机工作台](http://localhost:4390)，点击 **直接进入测试**，即可免密码体验独立测试空间。首次正式使用时可在账号入口创建管理员。仓库包含已构建的前端，修改界面源码后运行 `npm run build`。

## 从三维工单到班次复核

| 角色 | 在平台中做什么 | 可以带走什么 |
|---|---|---|
| 工艺与集成工程师 | 从场景任务库选工单，核对坐标、设备尺寸和站点顺序，运行仿真并回放交接过程 | 带配置、轨迹和事件的实验记录 |
| 班组长 | 班前冻结模型预测和原排班估算，班后登记实际交付、可供件数和台账来源 | 含目标、偏差和实绩版本的班次验收单 |
| 项目负责人 | 从汇总进入误判、供单受限或缺报清单，打开原记录复核并跟踪更正 | 按归档和复核时点导出的 CSV |

[![三维工单、班前冻结、班后核对及版本更正的操作流程](docs/media/v4.15-workflow.png)](docs/media/v4.15-workflow.png)

**越库搬运示例。** 目标为 680 件，模型预计完成 680 件。若本班可供 900 件、交付 600 件，且工况与计划一致，这班会出现在「平台误判达标（可比）」清单中，交付缺口为 80 件。若本班只下达 300 件且全部交付，则归入供单受限组；这些交接单能说明订单已交齐，设备在持续供单时的产能还需另行验证。数字来自演示台账。[操作与计算示例](docs/INDUSTRIAL_PILOT.md)

### 实际界面

桌面端可从「到期待回填」清单按到期时间逐班补录。点击图片可查看原图。

[![桌面端的到期缺报清单，按最早到期排序](reports/v4.15-ui/overdue-review.png)](reports/v4.15-ui/overdue-review.png)

<details>
<summary>查看手机端的供单受限清单</summary>

[![手机端显示班号、可供件数及实际交付](reports/v4.15-ui/mobile-demand-review.png)](reports/v4.15-ui/mobile-demand-review.png)

</details>

4.15.0 的桌面交付版通过 **394 项回归测试**，另以 12,000 条合成班次核对 36 个项目、归档与分组筛选组合。上述结果用于复核软件行为，工厂产能和预测误差需要独立现场班次验证。[回归记录](reports/v4.15-installed-regression.log) · [清单复算](reports/v4.15-scale.json) · [浏览器验收](reports/v4.15-installed.json)

### 三维场景实拍

| 工业仓储 | 加工车间 | 机械臂工位 |
|---|---|---|
| ![仓储工作区](docs/media/warehouse-overview.png) | ![加工车间](docs/media/factory-onsite.png) | ![精密工位](docs/media/workcell-overview.png) |


这是在 v3 的三维与科研引擎基础上重建的本地全栈平台。项目、场景配置、资产、服务端仿真、空间关系复核、轨迹回放、实验比较、真实训练记录、成员权限和审计连接在同一个工作空间中。


## 系统架构

浏览器通过同源 API 读取项目与调度任务。正式仿真实验在独立 Worker 中执行，生成可回放的轨迹和空间约束证据。现场评估以可核查的仿真实验为依据，冻结预测并读取经人工核对的台账。空间关系复核可独立运行。

```mermaid
flowchart LR
    A["React 与 Three.js 工作台"] --> B["Express API · 会话及项目权限"]
    B --> C["运动仿真 Worker"]
    B --> D["空间关系复核"]
    C --> E["轨迹、事件及几何证据"]
    E --> F["班次估算 · 冻结预测"]
    G["现场签收单或 WMS 导出"] --> H["实绩登记及修订"]
    F --> H
    H --> I["复核清单 · PDF 打印与 CSV 交接"]
    D --> J[("SQLite · 项目及证据")]
    E --> J
    H --> J
    J --> I
```

[Agent 与仿真原理](docs/AI_AGENT_OVERVIEW.md) · [使用手册](docs/使用手册.md) · [开源资产来源](docs/SOURCES.md)

<details>
<summary>查看 4.2 历史架构图与介绍图</summary>

[![RelVerify3D 4.2 底层整体架构](docs/media/system-architecture.png)](docs/media/system-architecture.png)

[架构图 SVG](docs/media/system-architecture.svg) · [历史系统介绍图](docs/media/system-overview.png) · [4.2.0 历史运行包](https://github.com/yengh350-dev/RelVerify3D/releases/tag/v4.2.0)

</details>

## 4.3：可执行工业工况与连续运动检查

新增日常作业/局部检修工况，将限速、禁入、到站作业、场景校核和三维显示连接起来。新任务默认启用日常作业，历史配置保留几何基线。

- 实际执行区域限速、检修绕行和累计 21 秒默认到站作业；检查、保存、后台运行及回放使用同一规则快照。
- 连续时间扫掠检查动态人员；已知路径上的提前制动、新局部预测检查与静态碰撞粗筛；最终拦截仍是理想停驻。
- 60 组固定几何消融中，栅格路径成本全部一致，搜索扩展节点减少 **32.2%**。133 项自动化测试通过；12 组工业回合完成 5/5 目标并满足本模型检查。
- 工况与校核页签、可定位规则标线、数值限速牌、检修隔离设施、作业倒计时、规则违规证据与可导出校核报告。

[升级说明与仍存不足](docs/UPGRADE_V4_3.md) · [13 维度审计](reports/v4.3-critical-audit.md) · [可复现算法证据](reports/v4.3-industrial-algorithm-benchmark.json) · [后续研究设计](docs/INDUSTRIAL_RESEARCH_ROADMAP.md)

本轮提高的是合成工业场景的规则、过程、规划和证据一致性。真实感知、接触动力学、多机调度、实厂标定与统一证据—行动 Agent 仍需继续研究。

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

