<p align="center">
  <img src="branding/logo/picsur.svg" width="76" height="76" alt="">
</p>

<h1 align="center">Picsur-Plus</h1>

<p align="center">面向个人博客和家庭 NAS 的自托管图床</p>
<p align="center">
  <a href="https://github.com/BiancoCat/Picsur-Plus/releases">下载版本</a> ·
  <a href="#快速部署">快速部署</a> ·
  <a href="GALLERY.zh-CN.md">使用指南</a> ·
  <a href="https://github.com/BiancoCat/Picsur-Plus/issues">问题反馈</a>
</p>

把新图片默认存到 NAS，给博客配图单独设置来源白名单，再用有期限的链接分享其他照片。Picsur-Plus 可以在同一个图库里管理 WebDAV、S3 兼容桶、本地目录和 PostgreSQL 中的图片。

![Picsur-Plus 图库，左侧为多级分组和相册，右侧为缩略图与批量操作](docs/images/gallery.png)

## 可以怎么用

| 场景 | 配置方式 |
| --- | --- |
| 服务器磁盘紧张 | 在「存储位置」添加 NAS，测试通过后设为全站默认。未分组的新图片也会写入 NAS。 |
| 博客和私人照片共用图床 | 在「分组与防盗链」设置存储、格式和访问策略。子分组可以分别继承或覆盖。 |
| 一张图片用于多个相册 | 同一张图可加入多个相册并设为封面。同一账户、同一存储中内容相同的文件默认去重。 |
| 整理旧图 | 批量移动时可以只改分组，也可以迁移文件并保留图片 ID。回收站保留期可选 7、30 或 90 天。 |
| 截图和外链 | 支持 ShareX、API、直接链接和 Markdown。可创建带期限、可单独撤销的分享链接。 |

<details>
<summary>查看多级分组与深色模式下的存储管理</summary>

![分组与防盗链](docs/images/groups.png)

![存储位置与默认存储配置](docs/images/storage.png)

</details>

## 快速部署

以下步骤适用于首次安装。需要 Git、OpenSSL、Docker 和 Docker Compose v2。首次启动会在本机从源码构建镜像，需要联网下载依赖。资源有限时，可以在同架构的电脑上构建，再按下方说明导入服务器。

```sh
git clone https://github.com/BiancoCat/Picsur-Plus.git
cd Picsur-Plus
sh support/init-env.sh
docker compose up -d --build
docker compose ps
```

打开 [http://127.0.0.1:8080](http://127.0.0.1:8080)，用 `admin` 登录。初始密码是项目根目录 `.env` 里的 `PICSUR_ADMIN_PASSWORD`。初始化脚本不会覆盖已有的 `.env`。

- **远程访问** 默认仅监听宿主机回环地址。可在同机配置 HTTPS 反向代理，或将 `.env` 中的 `PICSUR_BIND` 改为宿主机的内网 IP，再执行 `docker compose up -d`。
- **保存密钥** 请单独备份 `.env`。其中的 `PICSUR_STORAGE_KEY` 用来解密 WebDAV 和 S3 连接凭据，不要在更新时重新生成。
- **查看启动日志** 可执行 `docker compose logs --tail=100 picsur`。数据库就绪后应用会自动运行迁移。

<details>
<summary>在另一台机器上构建镜像</summary>

在与服务器 CPU 架构一致的构建机上，进入同一版本的源码目录，运行以下两条命令。

```sh
docker build -t picsur-plus:local .
docker save picsur-plus:local | gzip > picsur-plus.tar.gz
```

将镜像文件和同版本的 `compose.yaml`、`support/init-env.sh` 按原目录结构复制到服务器。只在首次安装时初始化环境文件。

```sh
docker load -i picsur-plus.tar.gz
sh support/init-env.sh
docker compose up -d --no-build
```

</details>

## 把新图片存到 NAS

| 存储 | 准备工作 |
| --- | --- |
| WebDAV | 在 NAS 上启用 WebDAV，创建可读写的目录和专用账户。填写后端可以访问的完整目录 URL，建议使用 HTTPS。 |
| S3 兼容桶 | 准备私有桶、端点、区域和访问密钥。可按服务要求切换路径式访问。 |
| 本地 / SMB | 先在宿主机挂载共享目录，再映射进容器。SMB 凭据由宿主机管理。 |
| PostgreSQL | 初始默认位置。使用外部存储后仍需它管理账户、权限、文件引用及未迁移的图片。 |

1. 打开「设置 → 存储位置」，选择对应类型，填写参数并点击「测试并保存」。测试会写入、读回并删除随机文件。
2. 点击该位置的「设为默认」。分组已指定的位置优先，未指定时逐级向上查找，再使用全站默认。ShareX 未指定分组时会先应用账户的默认上传分组。
3. 切换默认位置只影响新上传。要迁移已有图片，请在图库中选图，点击「移动」并选择迁移文件。建议先选少量图片核对直链和原图。

<details>
<summary>本地目录和已挂载 SMB 共享的 Compose 示例</summary>

确认挂载已生效，且容器内的 `node` 用户可以读写目录。在项目根目录新建 `compose.override.yaml`，填入实际挂载路径。

```yaml
services:
  picsur:
    environment:
      PICSUR_STORAGE_ROOT: /data/photos
    volumes:
      - type: bind
        source: /mnt/nas/picsur
        target: /data/photos
        bind:
          create_host_path: false
```

执行 `docker compose up -d`，再在设置中添加「本地 / SMB」。挂载失效时请先停止写入，防止文件落到宿主机的挂载点目录。

</details>

## 博客防盗链与 CDN

未分组图片默认公开。建议创建「博客配图」分组，选择 WebP 和域名白名单，填入文章所在域名，再决定是否允许空 Referer。私密图片可设为「仅自己」。来源校验能减少普通盗链，不能代替身份验证。

使用 EdgeOne 等 CDN 时，请保留查询参数和 Referer，遵守源站的 `Cache-Control`。如果无法保证，请让受限链接绕过缓存。收紧策略后要刷新历史缓存。图片存入 NAS 可以节约服务器磁盘，访客请求回源时仍会使用家庭上行带宽。

## 升级与开发

从原版 Picsur 或旧部署迁移前，请备份数据库、外部文件和密钥，在副本上验证。新建 Compose 项目可能会创建新的数据卷，请先确认数据库和卷的指向。不要直接把旧版 PostgreSQL 数据目录挂到另一主版本。详见[数据与升级](GALLERY.zh-CN.md#数据与升级)。

源码使用 Angular、NestJS、PostgreSQL、Node.js 22 和 pnpm 9.6.0。原生图像依赖需要编译工具，支持的图片格式取决于平台和 libvips 构建。开发及测试命令见[开发验证](GALLERY.zh-CN.md#开发验证)。

## 项目来源

Picsur-Plus 由 [BiancoCat](https://github.com/BiancoCat) 独立维护，基于 [CaramelFur/Picsur](https://github.com/CaramelFur/Picsur) 的 [f47df7f](https://github.com/CaramelFur/Picsur/commit/f47df7fa49c45447f94dd6e498ad0553cd010dad) 继续开发。感谢 Caramel 和所有原项目贡献者。仓库保留原项目提交历史和 [GNU AGPL v3 许可证全文](LICENSE)。

[版本记录](CHANGELOG.md) · [安全问题反馈](SECURITY.md)
