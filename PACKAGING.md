# v4 完整交付包

完整包包含：前后端源码、构建网页、全部原生三维运行资源、锁定 npm 依赖、macOS 通用 Node 运行时、60 张原始 BARN 世界、投影图、训练样本与权重、报告、测试、许可、来源与使用/接口/部署说明。

不包含：storage 用户账号/数据库/密钥/上传文件、.env、本次虚构 QA 账号、Git 内部目录、旧静态云站点关联配置 .openai 与临时文件。实际原文件夹中的 storage 不删除，用户数据保留。包解压后建立独立工作空间。

macOS 双击“启动软件.command”；Windows/Linux 安装对应 Node ≥22.13 后重新执行 npm ci --legacy-peer-deps，不能把 Mac 原生依赖当成跨系统通用二进制。

保留自有代码 MIT、React Bits MIT+Commons Clause、GSAP Standard No Charge、CAD Apache-2.0、CC0 素材、OFL 字体及其他组件许可。不得用本项目 MIT 覆盖第三方约束。

交付前从独立暂存目录使用包内 Node 启动并验证静态网页/健康接口；完整功能由项目自动化与浏览器验收覆盖。
