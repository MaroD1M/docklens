# DockLens

[![Release](https://img.shields.io/github/v/release/MaroD1M/docklens)](https://github.com/MaroD1M/docklens/releases)
[![GHCR](https://img.shields.io/badge/ghcr.io-marod1m%2Fdocklens-2496ED?logo=docker&logoColor=white)](https://github.com/MaroD1M/docklens/pkgs/container/docklens)
[![License](https://img.shields.io/github/license/MaroD1M/docklens)](LICENSE)

DockLens 是一个 Docker 容器 IP、端口和端点可视化面板。单镜像、单容器、只读采集，打开页面就能看清每个容器在哪个网络、哪个 IP、哪个端口，并直接复制访问地址。

作者 [MaroD1M](https://github.com/MaroD1M) · 仓库 [github.com/MaroD1M/docklens](https://github.com/MaroD1M/docklens)

![总览](docs/screenshots/overview.png)

## 功能

- 统一展示容器、网络、端口、IP 和端点
- 识别发布端口、内部 EXPOSE 端口和 host 网络推断端口
- 支持多网络、多 IP、IPv4 / IPv6
- 一键复制 IP、`IP:Port`、URL，支持 JSON、CSV、Markdown 导出
- 端点列表每页 50 条，支持排序、筛选和详情抽屉前后切换
- 同一应用同端口的 TCP/UDP 与 IPv4/IPv6 合并展示，详情列出全部协议与地址
- 命令面板（`Ctrl/Cmd+K`）快速跳转页面、刷新和打开端点
- 筛选、排序和分页同步到 URL；总览图表可钻取，顶栏可打开活动与告警
- 端口矩阵、空闲端口段、基于已采集端点的端口占用检查（不主动探测实时 socket）
- Docker 子网、网关、IP 池和子网重叠提示
- 容器网络拓扑图（仅 HOST / LAN / HOST_NET 端点）
- 收藏、隐藏、标签，持久化到本地
- 数据状态标记：实时 / 运行异常 / 数据过期 / 离线演示
- 深色主题层次与舒适度、移动端状态与刷新、减少动效
- 支持群晖 Container Manager 单容器部署

![端点清单](docs/screenshots/endpoints.png)

## 群晖一键部署

Container Manager → 项目 → 新增，项目路径选 `/volume1/docker/docklens`，直接粘贴下面内容。镜像固定为当前版本，通常只需要修改 `DOCKLENS_LISTEN` 里的端口，其他保持默认。

```yaml
services:
  docklens:
    image: ghcr.io/marod1m/docklens:v0.0.7
    container_name: docklens
    restart: unless-stopped
    network_mode: host
    environment:
      TZ: Asia/Shanghai
      DOCKLENS_LISTEN: 0.0.0.0:7577
      DOCKLENS_DATA_DIR: /data
      DOCKER_HOST: unix:///var/run/docker.sock
    volumes:
      - ./data:/data
      - /var/run/docker.sock:/var/run/docker.sock:ro
    read_only: true
    tmpfs:
      - /tmp
    security_opt:
      - no-new-privileges:true
    healthcheck:
      test: ["CMD", "/docklens", "healthcheck"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 10s
```

也可以直接使用仓库中的 `docker-compose.synology.yml`。启动后访问 `http://<NAS-IP>:7577`。升级时修改其中的 image 标签。数据保存在 `./data`，备份时复制该目录即可。

## Docker Compose

从源码构建：

```bash
git clone https://github.com/MaroD1M/docklens.git
cd docklens
cp .env.example .env
docker compose up -d --build
```

使用预构建镜像，不需要本地构建：

```bash
docker compose -f docker-compose.pull.yml pull
docker compose -f docker-compose.pull.yml up -d
```

默认监听 `7577`。使用 bridge 模式时，建议在 `.env` 中设置 `DOCKLENS_HOST_IP` 为 NAS 的局域网 IP，复制出的地址才可访问。只在本机访问时，把 `DOCKLENS_BIND` 改为 `127.0.0.1`。

## 配置

直接运行二进制时只需要设置 `DOCKLENS_LISTEN` 等应用变量。使用仓库中的 Compose 文件时，`DOCKLENS_BIND` 和 `DOCKLENS_PORT` 只是 Compose 的端口映射插值变量，容器内应用实际监听的地址仍由 `DOCKLENS_LISTEN` 决定。

| 变量 | 默认值 | 说明 |
|---|---|---|
| `DOCKLENS_LISTEN` | `127.0.0.1:7577` | 应用监听地址；群晖 / Compose 示例中设为 `0.0.0.0:7577` |
| `DOCKLENS_DATA_DIR` | `./data` | 元数据目录 |
| `DOCKLENS_REFRESH` | `30` | 自动扫描间隔秒数，最小 5 |
| `DOCKLENS_SCAN_TIMEOUT` | `15` | 单次扫描超时秒数 |
| `DOCKLENS_HOST_SCAN` | `false` | 是否扫描宿主机监听端口（完整模式开启） |
| `DOCKER_HOST` | `unix:///var/run/docker.sock` | Docker API 地址 |
| `DOCKLENS_HOST_IP` | 空 | 多网卡或 bridge 模式下指定首选宿主机 IP |
| `DOCKLENS_VERSION` | `0.0.7` | Compose 镜像标签；未配置时回退 `latest` |
| `TZ` | `Asia/Shanghai` | 时区 |

`docker-compose.yml`、`docker-compose.full.yml` 和 `docker-compose.pull.yml` 的主机端口由 `DOCKLENS_BIND`（默认 `0.0.0.0`）与 `DOCKLENS_PORT`（默认 `7577`）控制。`DOCKLENS_DEV`、`DOCKLENS_WEB_DIR` 和 `DOCKLENS_HOST_ID` 属于内部开发变量，普通部署无需设置。

完整变量和部署说明见 [部署文档](docs/DEPLOY.md)。

## 安全说明

- 面板只调用 Docker 只读接口，不提供启停、删除或 Compose 编辑
- Docker socket 以只读方式挂载
- API 不返回容器环境变量值
- 不联网、不遥测、不请求外部 CDN
- 没有内置登录，默认面向可信局域网
- 公网访问请使用 VPN，或在反向代理上增加认证

Docker socket 等价于宿主机高权限，请只运行可信版本的镜像。

## 文档

- [部署文档](docs/DEPLOY.md)
- [API 文档](docs/API.md)
- [安全策略](SECURITY.md)
- [贡献指南](CONTRIBUTING.md)
- [更新日志](CHANGELOG.md)

## 作者

MaroD1M

- GitHub: [github.com/MaroD1M](https://github.com/MaroD1M)
- 仓库: [github.com/MaroD1M/docklens](https://github.com/MaroD1M/docklens)
- 问题反馈: [Issues](https://github.com/MaroD1M/docklens/issues)
- 安全报告: [Security Advisories](https://github.com/MaroD1M/docklens/security/advisories/new)

## License

GNU Affero General Public License v3.0 or later.

Copyright © 2026 MaroD1M. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

基于本项目修改后通过网络提供服务时，也需要按 AGPL-3.0 开放对应源代码。
