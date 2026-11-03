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
| `/projects/{id}/runs/batch` | 以同一配置提交 2–4 种任务排序策略，整组原子创建，202 |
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

`config` 与 `scenarioId` 至少提供一个；策略列表必须包含 2–4 个不重复的合法值。各项共享同一规范化配置，仅 `ordering` 不同；全部校验及队列容量检查通过后，在一个数据库事务内创建整组记录，再入队实际计算。成功返回 202，`data={runIds,runs}`。错误返回 422 或 429，整组不创建。`learned` 仅可用于 BARN；当前机械臂和无人车拒绝任务排序策略批处理，以免产生无意义的算法比较。

### 权限、取消及实验依据

项目列表、详情、创建和更新响应增加 `canEdit` / `canManage`，由全局角色与项目权限共同决定。全局只读成员不会因为项目编辑授权得到写权限。后端仍对所有写请求独立检查。

`POST /api/v1/runs/{id}/cancel` 返回 `{cancelled,status}`。取消先写入终态，再等待 worker 退出；迟到的进度、结果和错误不会覆盖取消记录。已结束的任务返回 `cancelled:false`，保留原结果。

新结果的 `engineVersion` 是执行引擎源码 SHA-256；`world.geometryHash` 在执行前根据场景几何、设备、起点、动态障碍参数及 BARN 地图 ID 计算，不包括策略、计时或对象标签。比较工具可据此识别不同引擎和几何条件，旧结果仍可单独查看。

SQLite 连接设置 5 秒 busy_timeout，以处理本机密码恢复工具与 worker 结果写入的短暂竞争。验证使用临时数据库和受控短暂写锁，不接触用户数据库。

## 工业布局版本（4.2）

配置中的 `layout` 取 `legacy` 或 `industrial-v1`，API 缺省为 `legacy` 以保持历史几何。`industrial-v1` 仅用于 `warehouse` / `factory`；其他组合返回校验错误。新界面显式发送该字段，服务端 worker、预览、回放共用生成器。目标坐标按所选布局的真实尺寸和障碍检查。

结果保留 `world.layout`、`world.height`、`world.zones` 与实际几何指纹；`zones` 是作业标线，不属于碰撞集合。只有世界的 `obstacles` 与动态包络参与工业规划检查。新增场景不能与旧几何结果直接混排性能。
