# 贡献说明 · Contributing

欢迎提 issue 和 pull request。Issues and pull requests are welcome, in Chinese or English.

## 规范正文

- 规范目前是草稿，改动方向以作者的审定为准。提议修改时，请说明它解决什么实际问题，最好附一个能复现的例子。
- 规范的读者是 Agent。条文要具体、可检验，避免“适当”“尽量”这类无法验收的措辞。
- 新增规则时，在[验收规则](spec/05-验收规则.md)里同时写出怎样检查它。

## 示例与代码

- 示例课题库里的课题、人物和单位必须是虚构的。不要提交真实的课题、人名、邮箱或本机路径。
- 提交前运行：

  ```bash
  python -m unittest discover -s tests
  python tools/privacy_scan.py
  ```

- `demo/assets/panorama/` 由 `scripts/sync_frontend.py` 从参考实现同步而来。对前端的修改请在 issue 里描述，由维护者在参考实现中修改后再同步。

## 许可

提交到本仓库的文字与示例按 CC BY 4.0 授权，代码按 Apache-2.0 授权。

## 在线演示的发布

仓库根目录可以直接作为 GitHub Pages 站点：在仓库设置的 Pages 里选择从 `main` 分支的根目录发布。根目录的 `index.html` 会转到 `demo/`，`.nojekyll` 让 Pages 原样提供所有文件。`demo/index.html` 里的 `demo-repo` 填上仓库地址后，详情面板里的出处会在 GitHub 上打开到对应行。
