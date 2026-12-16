# 示例课题库：雾屿海岸与极地实验室

**全部虚构。** 实验室、作者、课题、合作者、单位、城市和数据都是编造的。代表图由 [`tools/make_figures.py`](../../tools/make_figures.py) 用合成数据画出，每张标有 *Synthetic*。

这个课题库按[研究状态规范](../../spec/)组织，用来演示规范的用法：

- 6 个研究大类、6 个研究组、42 个课题与想法、24 位合作者、2 个团队、10 个单位。
- 阶段分布：想法 5、探索 9、主线 9、成稿 5、投稿或完成 5，另有 9 个待核。
- 8 个课题等作者处理，13 个课题带着 Agent 的建议等作者确认。

## 从哪里看起

- 一个课题的全部内容：[`topics/eddy-rim/`](topics/eddy-rim/)。先看 [`README.md`](topics/eddy-rim/README.md)（课题卡），再看 [`ledger.jsonl`](topics/eddy-rim/ledger.jsonl)（认知状态台账），每行的 `source` 指向 [`notes/record.md`](topics/eddy-rim/notes/record.md) 里的原话。
- 研究大类与作者：[`lab.yaml`](lab.yaml)。
- 合作者与单位：[`people.yaml`](people.yaml)、[`institutions.yaml`](institutions.yaml)。

把它画成全景图：

```bash
python tools/build_demo.py
python -m http.server 8000     # 在仓库根目录运行，然后打开 http://localhost:8000/demo/
```
