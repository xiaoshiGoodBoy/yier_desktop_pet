# MySQL 初始化

`schema.sql` 面向 MySQL 8，创建账号、宠物状态、工作任务、事件提醒、陪伴日志和会话表。

命令行导入：

```bash
mysql -h 127.0.0.1 -P 3306 -u root -p your_database < db/schema.sql
```

也可以在数据库管理工具中选择目标 MySQL 数据库后执行整个 `schema.sql` 文件。

注意事项：

- 数据库字符集应使用 `utf8mb4`，否则中文或表情符号可能无法保存。
- 表主键使用 `CHAR(36)`，UUID 由应用生成后写入。
- `password_hash` 只保存 Argon2 或 bcrypt 生成的密码哈希，不能保存明文密码。
- 所有业务查询必须使用登录 Token 解析出的 `user_id`，不要信任客户端传入的用户 ID。
