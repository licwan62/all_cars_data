# 首页更改日志

登录后从总首页查看。root 点击某条日志可修改标题、说明和性质，或确认删除。自动差异保留原始证据，性质按日志分组设置。普通账号只读。搜索范围包括前后版本、标题、说明和原始差异。

## 发布与恢复

- 沿用根目录的 `python scripts/website.py build` 和 `publish`。A2 安装器在发布锁内比对实际在服版本和已校验候选。用版本目录名串联每次成功切换，差异文件 `changes.json` 与 release-manifest.json 同级，位于公开的 car 目录外。未切换的候选不可见，同文件重发不记新日志。
- 按全量 CSV 的市场和 DIMENSION-ID 比对，列出新增、移除和字段旧值、新值。ID 改名按移除及新增记录。US 与 TM 独立计数。其他文件在版本摘要按数据类别和路径列出。独立站点的更新可由 root 手动记录。
- 服务首次读取新版本时追溯到已入库版本，事务写入 SQLite。保留未入库的中间发布目录。删除日志保留版本已处理标识。备份 `/var/lib/ecs-changes/history.db` 使用 SQLite backup。首次补录可将 A2 的 ecs_site_install.py 与 seed.py、server.py 放在同一私有目录，向 seed.py 按时间传入已核实相邻的发布目录，首个目录用作基准。服务运行期间使用服务用户权限。
- ECS 使用 /opt/ecs-changes/server.py、systemd 的 ecs-changes.service 及 Nginx 的 /etc/nginx/home-changes.conf（routes.conf），在已有 auth_request 的 HTTPS server 内引入。静态文件 site-navigation.html 和 home-changes.js、home-changes.css 放 /srv/www/。更新引用时按实际部署字节的 SHA256 前 12 位设置版本号。先备份，执行 nginx -t，通过后平滑重载，最后切换首页。共享导航沿用现有哈希。

## 回归

在仓库根目录设置 `$env:ECS_FIXTURE_ROOT = (Resolve-Path 'work/ecs-ui-1216').Path`，运行 `python -m pytest scripts/ecs-navigation/changes/test_changes.py nodes/A2.网站发布/tests/test_ecs_site_publish.py`。预览与全站回归见 [界面规范](../../../docs/ECS界面规范.md)。
