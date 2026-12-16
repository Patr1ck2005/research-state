"""Small-corpus semantic map. Categories are used only to annotate the final clusters."""
from collections import Counter
import re

import numpy as np

STOP = set("""是否 能否 多少 估算 估计 一次 一个 同一 不同 相同 之后 如果 测量 记录
出现 比较 两个 之间 造成 对照 解释 增加 重新 单独 首次 可能 变化 时刻 时段 已经
当前 进展 下一 研究 问题 进行 直接 影响 先后 预测 位置 各自 保留 观测 修正
检验 改变 仍然 附近 需要 随后 其中 最后 判断 支持 阶段 方案 控制 结果 检查
时间 同时 计算 检测 误差 独立 关系 没有 配对 条件 一条 曲线 相邻 作为""".split())


# Preserve multi-character scientific nouns and reduce cut-through bigrams.
# The dictionary segments text. It contains no document ids or cluster assignments.
NOUNS = set("""海冰 浮冰 冰脊 碎冰 冰面 新冰 冰芯 裂隙 冰厚 卤水 排水 积雪 冰层 反照率
河口 潮位 潮波 潮汐 潮差 潮沟 汊道 增水 涨潮 退潮 落潮 流速 水位 径流 潮滩
泥沙 沙波 床面 颗粒 床沙 沉积 粒径 细砂 悬沙 剪切率 羽流 絮团 冲刷 沉降 起动
盐沼 碳通量 甲烷 有机碳 溶解碳 碳收支 碳库存 埋藏 藻屑 分解 碳输出 颗粒碳
冻土 冻崖 冰楔 冻结 地温 降温 融沉 冻胀 未冻层 融深 坍塌 裂缝 积水
湍流 混合 混合层 耗散 内潮 水团 温盐 热通量 层结 剪切 密度 波束 深层 盐度
入流 流量 侵入 表层 底层 振幅 界面 示踪 衰减 分层 涡缘 暖水 漂移 气泡
漂流器 层间 海底 波峰 风暴 孔隙水 反射 沟岸 滞后 侵蚀 盐水 迁移""".split())

def words(line):
    for span in re.findall(r"[一-鿿]{2,}|[a-zA-Z]{2,}", line.lower()):
        if span.isascii():
            yield span
        else:
            for i in range(len(span)-1):
                token = span[i:i+2]
                longer = span[i:i+3]
                yield longer if token not in NOUNS and longer in NOUNS else token


def unit(rows):
    return rows / np.maximum(np.linalg.norm(rows, axis=1)[:, None], 1e-12)


def agglomerate(distance):
    """Average linkage, with silhouette selection among the requested cut sizes."""
    n = len(distance)
    parts = [[i] for i in range(n)]
    cuts = []

    def quality():
        scores = []
        for group in parts:
            for i in group:
                if len(group) == 1:
                    scores.append(0)
                    continue
                a = distance[i, group].sum() / (len(group)-1)
                b = min(distance[i, g].mean() for g in parts if g is not group)
                scores.append((b-a)/max(a, b, 1e-12))
        violation = sum(max(0, 4-len(g), len(g)-int(.35*n)) for g in parts)
        return violation, -np.mean(scores)

    costs = distance.copy()
    np.fill_diagonal(costs, np.inf)
    while len(parts) >= min(5, n):
        if len(parts) <= 7:
            cuts.append((quality(), parts.copy()))
        if len(parts) == min(5, n):
            break
        i, j = sorted(np.unravel_index(costs.argmin(), costs.shape))
        a, b = len(parts[i]), len(parts[j])
        merged = (a*costs[i] + b*costs[j]) / (a+b)
        costs[i, :] = costs[:, i] = merged
        costs = np.delete(np.delete(costs, j, axis=0), j, axis=1)
        parts[i] = sorted(parts[i] + parts.pop(j))
    best = min(cuts, key=lambda c: c[0])[1]
    return sorted(best, key=lambda g: (-len(g), g[0]))


def coordinates(distance, groups):
    n = len(distance)
    center = np.eye(n) - np.ones((n,n))/n
    values, vectors = np.linalg.eigh(-.5*center @ (distance**2) @ center)
    xy = vectors[:, -2:] * np.sqrt(values[-2:].clip(min=0))
    for axis in xy.T:
        if axis[abs(axis).argmax()] < 0:
            axis *= -1
    xy /= max(xy.std(), 1e-12)

    # Retain local neighbours while separating near-coincident documents.
    nearest = np.argsort(distance + 3*np.eye(n), axis=1, kind="stable")[:, :8]
    links = np.zeros_like(distance)
    np.put_along_axis(links, nearest, 1, axis=1)
    links = (links + links.T)*.5
    if n > 9:
        for temperature in np.linspace(1, 0, 200, endpoint=False):
            delta = xy[:, None, :] - xy[None, :, :]
            r2 = np.sum(delta*delta, axis=2)
            strength = ((1.25-links)/(.01+r2)-links)/(1+r2)
            force = np.einsum("ij,ijk->ik", strength, delta)
            for members in groups:
                block = xy[members]
                force[members] += 4*temperature**2*(block.mean(axis=0)-block)
            xy += .12*temperature*unit(force)

    def project(angle):
        c, s = np.cos(angle), np.sin(angle)
        points = xy @ [[c,-s],[s,c]]
        low, high = np.percentile(points, [5, 95], axis=0)
        return np.clip((2*points-low-high)/np.maximum(high-low,1e-12), -1, 1)

    def loss(points):
        bias = abs(np.median(points, axis=0)).max()
        d2 = np.sum((points[:, None, :]-points[None, :, :])**2, axis=2)
        near = np.argsort(d2+10*np.eye(n), axis=1, kind="stable")[:, :8]
        kept = sum(len(set(a).intersection(b)) for a, b in zip(near, nearest))
        return max(bias-.25, 0), -kept

    return min((project(a) for a in np.deg2rad(np.arange(0, 90, 5))), key=loss).round(7)


def semantic(corpus, fields):
    ids = sorted(corpus)
    docs = [corpus[k].splitlines() for k in ids]
    n = len(ids)
    repeated = Counter(line for doc in docs for line in set(doc))
    counts = [Counter(t for line in doc if repeated[line] < max(2, .12*n)
                      for t in words(line) if t not in STOP) for doc in docs]
    df = Counter(t for doc in counts for t in doc)
    vocab = sorted(t for t in df if 1 < df[t] < .4*n and (t in NOUNS or df[t] >= 3))
    if len(vocab) < 5:
        raise ValueError("Too few shared terms to construct a semantic map")
    tf = np.array([[doc[t] for t in vocab] for doc in counts], dtype=float)
    # Give known terms four counts per occurrence before logarithmic compression.
    tf *= np.array([4 if t in NOUNS else 1 for t in vocab])
    idf = np.log((n+1)/(1+np.array([df[t] for t in vocab])))
    matrix = unit(np.where(tf > 0, 1+np.log(tf.clip(min=1)), 0)*idf)
    eigen, basis = np.linalg.eigh(matrix @ matrix.T)
    # Keep two latent axes per expected field for this short collection.
    rank = min(n-1, 12)
    embedding = unit(basis[:, -rank:]*np.sqrt(eigen[-rank:].clip(min=0)))
    distance = (1-embedding @ embedding.T).clip(0, 2)
    np.fill_diagonal(distance, 0)
    parts = agglomerate(distance)
    output = dict(zip(ids, coordinates(distance, parts).tolist()))
    clusters = []
    for i, group in enumerate(parts):
        members = [ids[j] for j in group]
        contrast = matrix[group].mean(axis=0) - matrix.mean(axis=0)
        titles = {t for j in group for t in words(docs[j][0])}
        ranked = sorted(range(len(vocab)), key=lambda j: (vocab[j] not in NOUNS, -contrast[j], vocab[j] not in titles))
        terms = [vocab[j] for j in ranked if contrast[j] > 0][:5]
        mix = Counter(cat for k in members for cat in fields[k])
        clusters.append(dict(id=f"c{i}", members=members, terms=terms, fields=dict(mix)))
    output["_clusters"] = clusters
    return output
