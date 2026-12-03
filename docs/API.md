# API 规范与实现

资源接口使用 `/api/v1`；认证由 Better Auth 管理于 `/api/auth`，遵循其官方协议。所有请求由 Axios 同源发送。资源 API 使用 `{ data, meta, requestId }` 成功结构；失败使用 `{ error: { code, message, details? }, requestId }`。响应同时含 `X-Request-ID`。认证接口返回上游结构，不强行包装。

## 书写规范

资源用复数名词，GET 读取，POST 创建/提交，PATCH 更新，DELETE 删除；完整设置与成员授权使用 PUT。任务的取消使用明确的 `/runs/{id}/cancel` 动作。ID 是服务端 UUID，前端不指定存储路径。项目关联由 `projectId` 明确传递，场景配置在提交时冻结。

服务端用 Zod 校验字段、有限数值、范围和设备领域匹配；坐标还检查几何可达性。SQL 使用绑定参数。客户端表单提示改善体验，不能替代服务端验证。

写请求必须携带 `X-RV-Client: web`；有 Origin 时需与配置一致，防止跨站来源。会话存于 HttpOnly/SameSite cookie，前端不在 localStorage 保存认证 token。非认证写接口也拒绝只读全局账号。

## 主要资源

| 接口 | 行为 |
|---|---|
| `/setup` | 仅数据库没有账号时创建首位管理员，重复初始化返回 409 |
| `/me` / `/workspace` | 当前会话身份和工作空间名称 |
| `/projects` / `/projects/{id}` | 项目创建、查询、编辑、删除；删除仅所有者/管理员 |
| `/projects/{id}/members` | 查看/编辑成员授权；所有者/管理员可管理 |
| `/projects/{id}/scenarios` / `/scenarios/{id}` | 配置保存、按 ID 读取、更新、删除 |
| `/projects/{id}/runs` | 按 config 或同项目 scenarioId 提交服务端任务，202 |
| `/projects/{id}/runs/batch` | 以同一配置提交 2–5 种任务排序策略，整组原子创建，202 |
| `/simulation/preflight` | POST 当前配置，独立 Worker 检查静态可达性与工况，返回报告 |
| `/runs` / `/runs/{id}` | 按项目/名称筛选后分页的实验摘要，以及单条完整结果 |
| `/runs/{id}/cancel` / `/runs/{id}/export` | 取消排队/执行任务，导出完整记录 |
| `/projects/{id}/relation-checks` | 读取记录 / 服务端执行并保存完整关系复核回合 |
| `/projects/{id}/assets` / `/assets/{id}` / `/assets/{id}/file` | 上传、删除、授权下载 |
| `/catalog` / `/training` | 数据资源、地图 ID、真实训练记录 |
| `/examples` | 导入三个示例项目和五次仿真；全部示例项目删除后可重新导入 |
| `/activity` | 当前用户操作；管理员可看工作空间审计 |
| `/admin/users` / `/admin/users/{id}` | 管理员创建账号、分配角色并撤销会话 |
| `/admin/system` / `/admin/settings` | 管理员读取状态、保存工作空间设置 |
| `/openapi` | OpenAPI 3.1 规范 |

Axios 示例见 `web/src/api.ts`。所有项目资源服务端都先校验项目访问；编辑成员还检查所有者权限，绝不只靠隐藏按钮。资产的下载路径由数据库中随机文件名确定。

## 请求示例

```ts
const result = await http.post(`/projects/${projectId}/runs`, {
  name: 'Warehouse global-ordering comparison',
  config: {
    domain: 'warehouse', device: 'robot', ordering: 'optimal',
    speed: 1, margin: 0.12, dynamic: false, mapId: 0
  }
});
const run = result.data.data;
```

## 数据与状态

任务记录状态是 queued/running/completed/failed/cancelled/interrupted；内部模拟状态独立为 completed/blocked/timeout 等。后台完成计算不代表任务成功。服务器重启把未完成任务标记 interrupted，不静默重新执行。

服务端 worker 采用固定 50ms 模拟步长。进度是任务执行中估计，最终结果含完整配置、world 摘要、实际指标、事件、遥测、采样轨迹和限制。回放轨迹按 0.2s 采样；实时引擎计算步长仍是 0.05s。规划耗时受机器与运行负载影响。

`openapi.json` 包含全部资源路径及核心配置 schema；部分管理对象 schema 用通用对象表示，字段细则见服务端对应 Zod 定义。认证、二进制下载与资源成功 envelope 不混用。


## 新增复现实验入口

- `POST /api/v1/examples`：创建 3 个示例项目，并提交 5 次服务端计算任务。已有示例项目时重复调用返回 409；全部示例项目删除后允许重新创建。示例内容不是写死的实验指标。
- `GET /api/v1/benchmarks/ordering`：读取 24 组固定种子、有向静态规划成本与实际执行路径的完整比较。

轨迹包含初始帧、末帧及每 0.2 s 帧，记录累计实际路程、任务完成列表、航向、关节与已建模间距。旧记录缺少累计路程时，回放显示采样路径估计，并保留原始最终指标。回放结束采用原实验状态，超时不会变成成功。

安全响应头允许本地 Gaussian 解码所需的 `wasm-unsafe-eval`，未开放通用 JavaScript `unsafe-eval`；`connect-src` 仅同源及本地 blob。

## 本地测试入口

`GET /api/v1/setup` 增加 `testEntry` 布尔值，表示当前是否允许显示免密码测试按钮。

`POST /api/v1/test/enter` 无需账号会话，但必须通过现有来源和 `X-RV-Client: web` 校验，并从本机回环地址直接访问；代理请求被拒绝。返回 `{data:{url}}`，前端跳转该地址。测试数据在独立目录持久化；启动失败返回 503。设 `RV_TEST_ENTRY=0` 后返回 403。

测试实例的 `GET /api/v1/me` 返回 `testMode: true` 与 `returnUrl`；退出按钮返回原平台，不撤销原账号会话。

## 4.1 研究工作流接口

### 服务端分页与轻量实验摘要

`GET /api/v1/runs?projectId=<id>&q=<名称>&page=1&limit=25` 先检查项目权限，按项目和名称筛选，然后分页。`projectId` 可省略以查询全部有权项目；`q` 是大小写不敏感的字面子串，不解释 SQL 通配符。`page` 从 1 开始；`limit` 为 1–200，兼容默认值为 200。成功结构保持 `data` 数组，`meta` 为 `{page,limit,total,pages}`，没有结果时 `pages=0`。

列表与项目详情内的 `runs` 返回相同轻摘要：配置、状态、进度、错误、时间，以及 `result.metrics/world/engine/engineVersion/step_s/source/schemaVersion`。`world` 包含 size、start、goals、geometryHash；不加载和传输轨迹、遥测、事件。完整结果仍通过 `GET /api/v1/runs/{id}` 和导出接口读取。

### 场景深链接与配置快照

`GET /api/v1/scenarios/{id}` 先校验所属项目访问权限，返回该场景的 id、projectId、name、config 和时间信息。提交实验可只给 `scenarioId`，使用已保存配置；同时给 `config` 时尊重显式提交的配置快照，`scenarioId` 保留为授权来源关联，不再静默丢弃用户的配置修改。跨项目的 `scenarioId` 返回 422；无权场景返回 403。

robot/car 自定义目标的 Y 坐标必须位于该场景的地面运动平面，允许最多 0.001 m 的输入舍入误差并规范化到精确平面高度。不满足条件时返回 `GROUND_HEIGHT_MISMATCH`。机械臂只支持固定顺序 `exact`；无人车保留 `exact` / `euclidean` 单次兼容（现有引擎的直线距离排序与转向约束规划），不宣称二者是不同的优化算法，也不接受 `optimal` / `learned`。

### 同条件策略批处理

`POST /api/v1/projects/{id}/runs/batch`：

```json
{
  "name": "同条件任务排序对照",
  "scenarioId": "可选的同项目场景ID",
  "config": {
    "domain": "warehouse", "device": "robot", "speed": 1,
    "margin": 0.12, "dynamic": false, "mapId": 0, "ordering": "optimal"
  },
  "orderings": ["euclidean", "exact", "optimal"]
}
```

`config` 与 `scenarioId` 至少提供一个；策略列表必须包含 2–5 个不重复的合法值。各项共享同一规范化配置，仅 `ordering` 不同；全部校验及队列容量检查通过后，在一个数据库事务内创建整组记录，再入队实际计算。成功返回 202，`data={runIds,runs}`。错误返回 422 或 429，整组不创建。`learned` 仅可用于 BARN；机械臂按固定工序执行。无人车可以对照固定工单和距离优先两种行驶方案，由于车辆接续控制不同，结果按方案分别列出。

### 权限、取消及实验依据

项目列表、详情、创建和更新响应增加 `canEdit` / `canManage`，由全局角色与项目权限共同决定。全局只读成员不会因为项目编辑授权得到写权限。后端仍对所有写请求独立检查。

`POST /api/v1/runs/{id}/cancel` 返回 `{cancelled,status}`。取消先写入终态，再等待 worker 退出；迟到的进度、结果和错误不会覆盖取消记录。已结束的任务返回 `cancelled:false`，保留原结果。

新结果的 `engineVersion` 是执行引擎源码 SHA-256；`world.geometryHash` 在执行前根据场景几何、设备、起点、动态障碍参数及 BARN 地图 ID 计算，不包括策略、计时或对象标签。比较工具可据此识别不同引擎和几何条件，旧结果仍可单独查看。

SQLite 连接设置 5 秒 busy_timeout，以处理本机密码恢复工具与 worker 结果写入的短暂竞争。验证使用临时数据库和受控短暂写锁，不接触用户数据库。

## 工业布局版本（4.2）

配置中的 `layout` 取 `legacy` 或 `industrial-v1`，API 缺省为 `legacy` 以保持历史几何。`industrial-v1` 仅用于 `warehouse` / `factory`；其他组合返回校验错误。新界面显式发送该字段，服务端 worker、预览、回放共用生成器。目标坐标按所选布局的真实尺寸和障碍检查。

结果保留 `world.layout`、`world.height`、`world.zones` 与实际几何指纹；`zones` 是作业标线，不属于碰撞集合。只有世界的 `obstacles` 与动态包络参与工业规划检查。新增场景不能与旧几何结果直接混排性能。

## 4.3 工业工况与预检

`operationProfile` 为 `baseline` / `shift` / `maintenance`；API 缺省 `baseline`，新建工业界面默认 `shift`。非基线工况只接受 `industrial-v1` 的仓储/加工车间，非法组合返回 422。工况保存、复制、批次提交与单次运行使用同一规范化配置。

`world.operations` 与旧 `world.zones` 不同：前者有实际生效的限速、全高度禁入和到站服务时间。禁入规则同时形成 `obstacles` 规划包络，目标进入禁区或间距不足时被 API 拒绝。限速规则针对设备参考点的地面投影，单位 m/s；服务时间单位 s，均为研究设定。

`POST /api/v1/simulation/preflight` 接收 `{config: Configuration}`，使用相同认证、Origin 和 X-RV-Client 约束，研究成员/管理员可调用。返回 `{data:{schema,valid,summary,checks,tasks,expanded,config,checkedAt,source,basis,...},requestId}`。`checks` 包含 `id,label,status,message`，状态为 pass/fail/info。静态校核通过不等于动态运行成功；车/臂使用明确受限的几何/运动学检查。

预检最多并发 2 个独立 Worker，15 s 超时，客户端断开时取消。繁忙返回 429，输入错误 422，超时 504；不创建实验或改变项目数据。

新运行结果 `schemaVersion=5`，保存完整障碍、规则、人员轨迹参数及网格配置，回放读取已保存快照。`engineVersion` 联合散列 mission-engine、industrial-operations、scenario-config 三个模块；`geometryHash` 包含规则。计量为 `continuous-operations-v3`，不与旧版混排。

新增指标：`serviceTime_s`、`waitTime_s`、`zoneViolationCount`、`zoneViolationTime_s`、`emergencyStops`、`minSweptClearance` 和 `controllerVersion`。轨迹帧保存目标 ID、服务阶段、剩余时间、当前位置限速及累计作业/等待；null 限速表示该处无区域限速，并非设备无速度上限。连续间距是保守下界，风险计数不是物理接触测量；最终紧急拦截仍为理想停驻。

结果排名除原有约束外，还拒绝区域超速、工况证据缺失与服务时间不足；不同工况和规则快照不能归因为排序算法差异。


## 4.4 运行可靠性

资源路径保持不变。资产上传增加结构与自包含准入检查，失败为 `422 INVALID_FILE`，返回具体原因。最多两个验证 Worker，30 s 墙钟时限；繁忙 `429 ASSET_CHECK_BUSY`，超时 `504 ASSET_CHECK_TIMEOUT`，断连终止。验证结束后重新确认权限，落盘及资产/审计事务失败会清理新文件。验证通过不等于通用 glTF 语义认证。

单个执行 Worker 默认墙钟时限 300000 ms，正整数环境变量 `RV_JOB_TIMEOUT_MS` 可调整。超时保留失败原因并回收线程；线程真正退出后释放并发槽位。取消立即记录终态，迟到消息不覆盖终态。预检采用相同退出后释放策略，仍为两个并发与15s时限。

回放 URL 支持 `/simulate?replay=<runId>&time=<seconds>`。这是前端定位参数，不改变存储结果。复查报告 `relverify3d.diagnostics.v1` 基于已存证据本地生成，含runId、findings、tasks、events与coverage；建议不等于根因认定。

## 4.5 提交回执与策略对照

单次及批量实验均可发送 `Idempotency-Key` 请求头。每次新的实验意图生成一个键，同一意图在未收到回执时沿用原键和原 JSON 请求体。键支持 1 至 128 个英文字母、数字或 `._:-`。服务端按用户、项目、提交端点和键识别操作，在同一数据库事务中写入实验、审计及回执。

首次受理和重试命中均返回 HTTP 202。重试命中还返回 `Idempotency-Replayed: true`，响应中的实验编号与首次受理一致。同一个键更换请求体将返回 HTTP 409 和 `IDEMPOTENCY_CONFLICT`。键格式错误返回 HTTP 422 和 `INVALID_IDEMPOTENCY_KEY`。回执为接受时的快照，实时进度可从实验详情查询。无键请求沿用逐次创建的行为。

`GET /api/v1/runs/{id}?view=comparison` 提供任务配置、队列状态、保存的场景与工况、指标和执行来源。页面用这些字段判定可比性。默认 `view=full` 的响应包含逐帧轨迹、遥测和事件。两种视图使用相同的项目权限检查。

BARN 学习策略的 `result.costModelHash` 是对加载后的模型执行 `SHA-256(UTF8(JSON.stringify(model)))` 得到的十六进制摘要。摘要覆盖整个模型对象，可用于核对两次实验是否使用相同模型文件内容的解析表示。比较多条学习记录时须核验这一字段，几何基线没有模型要求。

## 4.6 工序约束与复核记录

在场景保存、运行前校核与实验提交中，沿用同一份任务配置。可选字段如下。

| 配置字段 | 接口含义 |
|---|---|
| `templateId` | 仿真来源标记。允许 1–64 个小写字母、数字和连字符，提交时同时传入实际配置，数据库保存实际配置快照 |
| `facility` | 工业仓储布置支持 `crossdock`、`returns`，工业车间支持 `assembly`、`metrology`，均搭配 `industrial-v1`。能源设施支持 `inverter-yard`，园区支持 `parcel-depot`，均搭配 `legacy` |
| `goals[].after` | 此任务需要先完成的目标 ID 列表，最多 7 项。引用缺失、自引用、重复依赖和环均返回 422。机械臂任务的前置点须位于输入顺序的前部 |
| `goals[].action` | 机械臂动作 `pick`、`place` 或 `inspect`。显式取放流程会检查持件状态和再次取件位置。未提供动作的历史工序沿用原有 ID 约定 |

`POST /api/v1/simulation/preflight` 的任务行会返回已设置的 `after`、`action`。实验结果中的 `world.goals` 保存执行所用任务，`metrics.completed` 保存实际完成顺序。比较时会核对工序，旧实验可按原配置重放。

`POST /api/v1/projects/{id}/relation-checks` 接受 `scene`、`change`、`query`、`strategy`、`budget` 和 `seed`，可附复核来源 `templateId`。提供的非空来源 ID 须对应当前场景中的内置复核工单，否则返回 HTTP 422 和 `RELATION_TEMPLATE_MISMATCH`。服务端执行并保存完整策略回合，返回 HTTP 201。查询语法不支持时返回 HTTP 422 和 `QUERY_INVALID`。

`GET /api/v1/projects/{id}/relation-checks?view=summary&page=1` 每页返回 12 条摘要，`meta` 提供 `page`、`limit`、`total`。摘要含 `outcome` 和 `steps`。通过 `GET /api/v1/relation-checks/{id}` 获取单条完整证据。这些读取均受项目访问权限约束。默认列表视图沿用最近最多 100 条完整记录的行为。

## 4.7 班次交接、复跑与指定观察

`GET /api/v1/projects/{id}/overview` 遵循项目读取权限。响应含 counts（runs、scenarios、active）、activeRunId、最近五份配置和最近五次实验。运行结果只带判读所需的指标、工序和作业规则。

`GET /api/v1/projects/{id}/handoff?hours=8` 按创建时间列出仿真与复核。hours 支持 8、24、72，分页大小为 25。后续请求原样使用 nextCursor 并保留 hours。响应含 projectId、projectName、start、end、readAt、total、rows、nextCursor。非法游标返回 422。派生实验和复核的路径均复用项目权限检查。

提交单次和批量实验时，顶层可传 sourceRunId。服务端在同一提交事务内确认来源属于当前项目，与新实验一起保存。查无来源和跨项目引用均返回 422 RUN_SOURCE_UNAVAILABLE。复用幂等键时必须沿用原请求体。旧实验的来源为空。完整实验结果的 clearanceEpisodes 保存新移动仿真的逐段校核信息，机械臂对应值为 null。精简视图省略逐段数据。

`POST /api/v1/projects/{id}/relation-checks` 可传 sourceCheckId 和 observationViews；观察序列例为 ["V01","V09"]。服务端使用模拟环境逐次重新观察，校验预算、视点编号与重复项。省略序列沿用自动策略。来源与新回合须属于同一项目。

## 4.8 几何预检与精度证据

配置可选 arrivalTolerance_m，仅对 robot、drone 生效，范围为 0.005 至 0.1 米。省略时使用 0.1 米，显式提供的值随场景和运行保存。复跑可检查该字段，跨控制半径的实验不作同条件排名。

格式与工序合法、仅几何位置冲突时，预检返回 HTTP 200 和 valid=false，包含各站点的检查结果。保存配置与提交运行仍会拒绝冲突坐标。无人车预检的 staticReachable 可以为 null，表示预算内未证实；应结合 unverifiedGoalCount 和逐站说明解释。

新完整运行结果含 stationObservations，记录 goalId、phase、time_s、position_m。phase 为 station-arrival 或 tool-hold。显式设置到站控制半径时，metrics.stationAccuracy 存有对应的阈值、测量数、目标数、最大误差及判定，用于精简视图与完整记录的一致解释。位置验收导出的 tolerance_mm 和误差单位为毫米，原始位置及目标坐标为米，旧记录可能缺少测量。

新空间复核结果随响应返回 engineVersion、sensorModel、policyModel。重开旧记录可查看原观测，派生回合采用当前执行版本。

## 4.9 装载校核与复核语义

`POST /api/v1/simulation/preflight` 的请求体可在 config 同级指定 extraRadius_mm，范围为 0 至 1000。0 为默认。正值仅适用于 robot、drone、car，机械臂和越界值返回 422。此参数只用于本次静态预检，配置与工单不受该请求修改。

valid 和 unverifiedGoalCount 表示名义配置的结论。正值请求另返回 envelopeCheck 和各站的 envelope，分开判读。original 表示原路线经连续净距校验可用，alternative 表示另找到通过校验的路线，blocked 表示端点或分隔截面已有几何阻断证据，unverified 表示尚未证实。nominal 和 alternative 各自保留路径 X/Y/Z 坐标、路长、最小净距下界、达到该下界的线段和限制设施。障碍物数组下标可区分场景中同名货架。对于大型地图和不规则闭合区域，缺少解析阻断证据时可能返回 unverified。

到站验收报告可记录 uncertainty_mm。它是操作者指定的相对三维位置误差上界，单位毫米。报告逐站提供 lower_mm、upper_mm 和判定。空间复核接口继续接受已支持的受控查询，支持完整入区的否定和明确的净距比较。出现无法执行的额外限定时返回 422。

## 4.10 连续工单和交班复核

移动设备配置的 ordering 可选 listed。服务端按 goals 的输入顺序执行。单站可选 service_s，取值为 0 至 120 秒。省略时采用工况默认值，显式 0 表示到站即交接。运行和保存时，固定工单中的前置站必须排在本站前，违反此项返回 HTTP 422 和 LISTED_ORDER_CONFLICT。

预检请求增加 mode 字段。stations 是原有的独立到站校核。itinerary 返回 itinerary 对象，其中 goalOrder、legs、firstUnfinishedId、totalRequiredService_s 分别记录工单顺序、路段证据、首个未核实站和全单要求停留时间。每段保留起终点和有效净距，车还保留起终朝向及可重放控制。blocked 有工序或几何证据；unverified 表示限额内未找到证实路线；两者之后的路段标记为 skipped。机械臂在该模式下返回 unsupported。额外加载半径在本次预检内生效。

服务端运行结果 schemaVersion 为 6。移动设备的 metrics.handovers 保存每段的 fromId、toId、start_s、arrival_s、end_s、start_m、end_m、length_m、served_s、complete。未到站时 arrival_s 为 null。完整结果另有 stationObservations，可独立检查交接位置和到站时刻。dispatchWait_s 记录在发车点等待已知人员离开所用的仿真时间，已计入 waitTime_s。旧记录仍按原结果格式判读。

空间复核请求的 change 可设为 handover，表示第一次观察后收到场地版本变更通知。手动序列中同一版本内的视点不能重复，收到版本通知后可以重访原视点。revisionNotices 和逐次观察保存在完整结果中。

## 4.11 开工试跑、转位与停止记录

在 POST /api/v1/simulation/preflight 传入 mode=pace 和已应用的 config。移动机器人、无人车和无人机均可试跑。服务端按正式实验的配置规则验证输入，额外包络半径在此模式必须为 0；请先在配置中应用载荷净距。机械臂或单独追加半径返回 422 UNSUPPORTED_PACE_STUDY。并发和超时沿用预检 Worker 的约束，断开连接会释放正在计算的 Worker。

响应的 study 为 relverify3d.pace-study.v1。系统分别执行当前倍率及其 0.75、1.25 倍，限制在 0.25 至 1.5 的范围并去重。rows 保留每档倍率的判定与实测量。fastestSpeeds 给出通过全部建模约束且用时并列最短的档位；并列时 bestSpeed 优先保留当前档位，其次取较低档位。全部不合格时 bestSpeed 为 null。服务不创建项目、工单或实验记录。下载后的试跑单可在完整实验详情核对。

空间复核 change 增加 target-turned（目标原地转位）。转位工具从同一场地版本中读取已观察载物和标线区的位置、尺寸与朝向，导出的转位校核记录包含源视点、版本及关键姿态。已有的关系查询可继续使用。

中断工单的交接审计会核验实际走过的总距离、时长和驻站计量。读取完整结果时，还会核对末帧和终止日志。导出的 stop 信息保留未开始站点及其前置条件，已开始站点的剩余作业时间按该站的要求与实测量计算。

完整结果和各候选行均有 replaySignature。字段 schema 为 relverify3d.replay-samples.v1，frameCount 为签入的有序采样帧数，sha256 为规范化帧内容的摘要。正式仿真以 0.05 秒为一步，每四步记录一帧，并保留首帧与最后一帧。试跑以同样的顺序流式计算摘要。详情页从原始回放帧重算并与两侧指纹核对；历史结果未记录指纹时显示可核实的指标范围。

## 4.12 班次试点评估

以下路径均位于 `/api/v1/projects/{id}`，使用现有项目权限和同源请求规范。

| 操作 | 路径 | 返回值 |
|---|---|---|
| 选择来源 | GET /pilot-runs | 已结束的移动设备实验，每页 25 条。可用 runId 查指定项目中的单条记录 |
| 预览 | POST /field-pilots/preview | 服务端从本项目的实验记录重新计算，返回 id 为 null 的报告 |
| 归档 | POST /field-pilots | 提交相同参数和 UUID requestKey，首次写入返回 201、同内容重试返回 200、同键不同内容返回 409 |
| 交接 | GET /field-pilots | 按创建时间倒序，每页 12 条 |
| 重开 | GET /field-pilots/{pilotId} | 原项目、来源、输入、计时样本与结论的完整快照 |

分页接口均接受正整数 page，返回 data 数组与 meta.page、limit、pages、total。完成后台计算的工单可能缺少交接证据，预览时会给出判定理由。全局或项目只读成员可浏览既有报告。项目编辑者可以预览与归档。删除一个项目时，其报告一并删除。

请求样例：

```json
{
  "name": "越库单机早班",
  "runId": "<本项目已完成的实验 ID>",
  "inputs": {
    "mode": "repeat", "shiftMinutes": 480, "reserveMinutes": 45,
    "unitsPerOrder": 4, "targetUnits": 680, "resetSeconds": 45, "delayPercent": 20
  },
  "samples": [], "sourceNote": ""
}
```

`capacity.status` 为 meets、sensitive、shortfall、needs-reset 或 ineligible。缺少复位数据时保留 null，不用直线返程下界替代实际复位。`capacity.targetPace` 给出在另一计时项固定时的达标平均上限，null 表示当前条件不足或此项没有适用上限。提交 samples 时必须提供 sourceNote，每组包含 orderSeconds 和可选的 resetSeconds。field.slowCase 仅在计时可用时生成，可审计的完整字段见 openapi.json。

## 4.13 班次前瞻验收

所有路径均以 `/api/v1/projects/{id}` 开头，遵循已有项目权限。成功的冻结和回填返回 201，在同一操作者、项目及操作中重试相同 UUID 和内容返回 200，响应内容保持最初的快照。重新读取详情可获取最新状态。重复班号、已封存记录再次回填、未到期回填或重试键内容冲突会收到 409。

| 方法和资源 | 输入与结果 |
|---|---|
| POST /shift-trials | pilotId、shiftRef、带时区 plannedStart、basis（nominal / conservative）、baselineUnits、baselineSource、requestKey。预测、班长与目标直接来自本项目归档。班号在本项目内唯一 |
| GET /shift-trials | page 从 1 开始，每页 12 项，可按 pilotId 筛选。可传完整 shiftRef 精确查找，忽略首尾空白，统一全半角，ASCII 字母不区分大小写。两项筛选可同时使用。data 为记录数组，meta 含分页及服务器时钟 |
| GET /shift-trials/{trialId} | 读取来源指纹、冻结时刻、两方预测与班后实绩 |
| POST /shift-trials/{trialId}/actual | actualUnits、availableUnits、sourceNote、conditions（matched / changed）、deviationNote、requestKey。实际不可超过可供。changed 必须说明工况变化 |
| GET /shift-trial-summary | 项目或单归档汇总，返回两种预测在同一可比集合的平均绝对误差、平均偏差与误判分子分母，以及供单受限、到期缺报和全部已回填的计数 |
| GET /shift-trial-ledger.csv | 同范围的全量 UTF-8 BOM CSV，包含未回填项和变更工况。独立只读快照按行输出，文本中 CSV 引号、分隔符按规则转义，对表格公式开头的来源文本加单引号 |

预测与实绩必须在班次开始前、结束后分两次提交，以服务端时钟为准。件数均为非负安全整数。结束时间由归档班次分钟数推导。接口没有实验加速时钟。校准样本与验证班次的分离、计件标准、查验规则见《现场试点操作与验收》。


## 4.14 班次实绩更正

下列路径沿用项目作用域。首次回填建立实绩 V1，待回填记录显示 V0。读取旧版归档时按同一规则返回版本。首次回填和每次追加更正分别保留自己的提交回执。

| 方法和资源 | 输入与结果 |
|---|---|
| POST /shift-trials/{trialId}/corrections | 项目编辑者提交完整实绩、来源、非空 reason、正整数 expectedVersion 与 UUID requestKey。新版本返回 201。相同键和内容重试返回原回执 200。版本过期、记录尚未回填、实绩字段没有变化或重试键冲突均返回 409 |
| GET /shift-trials/{trialId}/corrections | 按版本倒序，每页 12 项。每条保留更正人、时间、理由，以及前后完整实绩和比较结果。支持 page 和 throughVersion。后者是包含端点的实绩版本上限，超出现行版本时按当前版本返回。翻页与导出同一份档案时沿用 meta.throughVersion |
| GET /shift-trial-summary | data 统计每个班次的最新实绩。meta.corrections 含 revisedTrials（涉及的班次）、entries（更正笔数）、upgraded（首次未达标、现已达标）、downgraded（首次达标、现未达标）。两项结论变化按交付目标计算，覆盖全部已回填班次 |
| GET /shift-trial-ledger.csv | 每班一行，追加当前实绩版本与更正次数。V0 表示尚无实绩 |
| GET /shift-trial-corrections.csv | 每笔更正一行，可按 pilotId 筛选。含两版计件和来源、可比性及误差。无更正时仅输出表头 |

重试传输失败的相同请求时复用原 requestKey。收到 TRIAL_VERSION_CONFLICT 后重新读取详情及历史，与已提交版本逐字段核对。确认后，以新的 expectedVersion 和 requestKey 提交修订。历史回执可用于追溯，读取详情可获取最新有效版本。


## 4.15 验收复核清单

以 `/api/v1/projects/{id}` 为前缀。GET `/shift-trial-review` 返回已授权项目的班次和 meta，包括 cohort、asOf、snapshot、page、limit、pages、total。page 从 1 开始，每页 12 个班次，可用 pilotId 限定来源归档。GET `/shift-trial-review.csv` 导出相同范围的全部匹配项，沿用班次对账表字段并增加筛选口径、复核时点 UTC 和目标缺口件。待回填的缺口留空。无匹配时 CSV 仅有表头。

| cohort | 选中的班次 | 排序 |
|---|---|---|
| all、comparable | 全部登记，或工况一致且供单充分的已回填班次 | 最近冻结优先 |
| modelFalsePass、baselineFalsePass | 对应预测曾达标、实际未达标的可比班次 | 交付缺口最大优先 |
| modelDeliveryMiss、baselineDeliveryMiss | 对应预测曾达标、实际未达标的全部已回填班次 | 交付缺口最大优先 |
| overdue | 截至复核时点已到期且未回填 | 最早到期优先 |
| changed、demandLimited | 工况变化，或工况一致但供单受限 | 最近冻结优先 |

首次读取可省略 snapshot。后续翻页或导出传回首次响应的 snapshot，沿用同一截至时点和记录范围。范围内的数据有写入，或将 snapshot 用于其他项目、归档或分组，服务端返回 HTTP 409（REVIEW_SNAPSHOT_STALE）。此时重新读取第一页。全项目清单随本项目任何班次写入失效，单归档清单只受本归档班次变动影响。每次请求都会重新验证项目访问权限。
