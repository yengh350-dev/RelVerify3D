# v4 开源复用与来源账本

## 实际采用

|组件|锁定版本|许可|实际用途|
|---|---|---|---|
|[animejs](https://www.npmjs.com/package/animejs)|4.5.0|MIT|总览单一品牌缓动|
|[axios](https://www.npmjs.com/package/axios)|1.20.0|MIT|前后端请求与文件下载|
|[better-auth](https://www.npmjs.com/package/better-auth)|1.7.7|MIT|账号、密码哈希、Cookie 会话与撤销|
|[express](https://www.npmjs.com/package/express)|5.2.1|MIT|同源 API 与资源服务|
|[express-rate-limit](https://www.npmjs.com/package/express-rate-limit)|8.7.1|MIT|请求限流|
|[gsap](https://www.npmjs.com/package/gsap)|3.15.0|Standard 'no charge' license: https://gsap.com/standard-license.|React Bits 可见内容动效|
|[helmet](https://www.npmjs.com/package/helmet)|8.3.0|MIT|安全响应头|
|[lucide-react](https://www.npmjs.com/package/lucide-react)|1.52.0|ISC|一致图标|
|[multer](https://www.npmjs.com/package/multer)|2.4.0|MIT|上传格式入口|
|[ogl](https://www.npmjs.com/package/ogl)|1.0.11|Unlicense|空间环形画廊|
|[react](https://www.npmjs.com/package/react)|19.3.0|MIT|页面与交互|
|[react-dom](https://www.npmjs.com/package/react-dom)|19.3.0|MIT|运行依赖|
|[react-router-dom](https://www.npmjs.com/package/react-router-dom)|7.18.4|MIT|关联工作流与深链接|
|[three](https://www.npmjs.com/package/three)|0.180.0|MIT|原生三维引擎|
|[zod](https://www.npmjs.com/package/zod)|4.6.5|MIT|输入校验|

React Bits 实际复制了固定提交的 AnimatedContent 与 CircularGallery TS-CSS 组件；文件位置、改动及哈希见 SOURCES.json。其许可为 MIT 附加 Commons Clause，不能将组件许可简化为无限制 MIT。GSAP 使用 Standard No Charge License，不是 MIT；本应用使用固定网页动效，不是可视化动画编辑器。许可原文或上游入口保留在依赖与 docs/licenses，详细条款见 [GSAP 官方许可](https://gsap.com/standard-license/)。

## 三维、数据和图片

Three.js、Spark、URDF Loader、方位控件、ROBOTIS CAD、Poly Haven 材质及 Khronos GLB 延续已经下载的官方资源，见 THIRD_PARTY.md。BARN 60 张公开合成地图实际参与 CPU 训练；另外 13 个资源仅提供官方入口，没有声明已下载或训练。

新增封面是生成的研究空间概念图，不是实验照片。6 张场景图为当前软件原生引擎截图，关联参数、出处和提示/过程记录保存为同名 JSON。真实外观不代表硬件标定或动力学准确度。

## 参考与采用的区分

界面层级参考 Carbon，三维控件和工程组织参考 Leva / React Three Fiber，动效取舍参考 Motion / UIverse。没有复制商业网站的整站品牌、图片或不明许可模板。实际复制的代码只记录为 React Bits 和既有第三方引擎资源；所有其他站点仅列为参考。

已应用用户指定的 ui-ux-pro-max、impeccable、react-bits、karpathy-guidelines 与 imagegen。plugin-creator 未找到对应可用技能；已有平台任务用现有工具完成，没有将不相干插件假称为已安装。

## 复现

package-lock.json 锁定 npm 依赖。SOURCES.json 记录依赖版本、许可证路径、运行时哈希和新图像哈希。恢复安装用 npm ci --legacy-peer-deps；重建用 npm run build；检查用 npm test。macOS 包含 Node.js 通用二进制及完整 Node 许可，其他平台需要对应官方运行时。

## 4.2 工业场景来源

本轮的厂房、货架细部、加工设备、工业 AMR、防护人员和工位设施均为项目内编写的参数化 Three.js 几何；没有将来源不明的商业 CAD 或图片装入项目。程序化微表面纹理在 Canvas 中生成；地面沿用已归档的 Poly Haven Concrete Floor 02（CC0）材质。材质实现参考 [Three.js MeshStandardMaterial 官方文档](https://threejs.org/docs/#api/en/materials/MeshStandardMaterial)。

`industrial-warehouse.png`、`industrial-factory.png`、`industrial-workcell.png` 是本版实际 WebGL 场景截图，旁边的 JSON 保存过程信息；不是实厂照片，也不是重建训练结果。所有尺寸与规划障碍来自 `mission-engine.js` 的版本化布局。
