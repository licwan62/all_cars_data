# ECS 管理平台桌面应用

登录 [站点首页](https://47.118.61.79/)，用 Edge 或 Chrome 地址栏的安装入口安装「ECS 管理平台」。若浏览器提供打开方式，选择独立窗口。业务页仍需联网和原账号授权。以前单独建立的网页快捷方式不会自动合并。

## 维护

- 清单、注册脚本、Service Worker 和三个图标由 routes.conf 指定的六个公开路径提供。其余位置延用原鉴权。id、start_url、scope 均固定为 /，不要在各项目再创建清单。域名或端口变化会改变应用身份。
- 根首页、账号、内部报表和 site-return-navigation.conf 引用 head.conf。该文件在首个 title 前添加安装元数据。新模块沿用公共导航即可，独立 HTML 应有 title 标签，代理应向 Nginx 返回未压缩 HTML。更新导航时保留 head.conf 引用。
- 静态安装资源每次重验证。仅图标在网络异常时回退到 Cache Storage。变更缓存结构时递增 sw.js 的版本。不要加入登录、页面、接口或业务文件。图标源为 icon.svg，运行 python pwa/render_icons.py 生成 PNG。
- 在 scripts/ecs-navigation 目录下设置 ECS_FIXTURE_ROOT 指向含 site 和 media 的快照目录。运行 python checks/serve.py 18964 candidate --basic，再从另一终端运行 python checks/pwa.py 18964 --install。仅使用本地测试账号和临时浏览器配置，静默安装后显式选择窗口模式，测试结束卸载。交互回归另用不带 --basic 的预览和 python checks/workspace.py 端口 --full。
- 发布时仅打包 public、head.conf、routes.conf、install.py。通过 Workbench 上传到 /srv/site-navigation 下新建的私有 pwa-随机串 目录，校验 SHA256 后解包并运行 python3 install.py。安装程序保留变更前配置，执行 nginx -t 和平滑重载。发布后在本机运行 python checks/pwa_live.py。回滚前核对 backup 与当前配置差异，保留后续无关变更，恢复对应配置及 previous 指向，再检查和重载 Nginx。

## 2026-12-16 验收

ECS 版本 pwa-AT3WDKkB。Edge 158 和 Chrome 159 在带 Basic 认证的本地快照通过首页、商品中心、尺码配对的可安装性检查。从尺码配对安装后，独立窗口启动到首页，进入商品中心仍为独立模式。仅三个图标进入 Cache Storage。桌面及移动交互回归通过。两款浏览器直连线上通过 TLS、静态资源字节比对、根作用域注册与未登录访问检查。未使用生产账号进行登录后安装。
