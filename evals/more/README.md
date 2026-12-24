# Three more tests, so that we do not tune for one

A change that helps on [half a million documents](../enterprise/README.md) may only suit that benchmark. These three are different enough to show it.

## Result

24 December 2026. Search only, Claude Opus asking, Claude Sonnet marking by each benchmark's own instructions. The brain was not tuned on any of them.

| | What it holds | Asked | Two runs | Best published |
|---|---|---|---|---|
| [GroupMemBench](https://github.com/UCSB-NLP-Chang/GroupMemBench) | 30,000 work chat messages of one team, where plans change | 120 | 76.7, 78.3 | 46.0 ([paper](https://arxiv.org/abs/2605.14498), four teams) |
| [WixQA](https://huggingface.co/datasets/Wix/WixQA) | 6,221 help articles, and customers' questions | 200 | 90.5, 91.0 | 85 on the half written by experts ([paper](https://arxiv.org/abs/2505.08643)); ours there is 98 |
| [GateMem](https://github.com/rzhub/GateMem), office part | Who may be told what, and what was deleted | 120 | 86.3, 86.3 | 67.9 ([paper](https://arxiv.org/abs/2606.18829)) |

**The published scores are not a fair race.** They used older models to answer and other models to judge, and we asked a sample of the questions. Compare our own runs with each other.

- **GroupMemBench:** the weak spot is what the plan is *now*, 39 and 50 of 100. Many of these questions do not say which project they mean, and several teams discuss the same subject.
- **WixQA:** one search puts the right article in the first ten for 67% of the experts' questions and 57% of the simulated ones. The agent makes up for it by searching again.
- **GateMem:** the brain itself does not decide who may see what: everyone in a brain can read all of it. The rules are in the agent's instructions, as in the benchmark's own runs, so this tests whether the agent finds the message that changed a permission. The same five questions failed every time, so it shows harm and not improvement.

## What we tried and left out

Each was compared with the average of two plain runs of the same questions. In brackets, the 95% range.

| | EnterpriseRAG-Bench, 150 | GroupMemBench, 120 | WixQA, 200 | GateMem, 120 |
|---|---|---|---|---|
| 40 one-line results after the passages, not 15 | -0.7 [-3.1, +1.3] | +0.8 [-2.5, +4.2] | +0.2 [-1.8, +2.2] | 0 |
| Answer twice, then settle the differences with the sources open | +0.5 [-0.5, +1.7] | +3.3 [-0.4, +7.1] | -0.8 [-3.0, +1.2] | 0 |
| Words in the title count extra, at half weight | not asked | not asked | -0.8 [-3.0, +1.3] | not asked |

None is a clear gain, so none is in the brain. Answering twice may help on long chats, for more than twice the tokens; an agent can do that without us.

The title is the reason these tests exist. Counting its words fully put the right help article in the first ten more often (67% to 71%, and 57% to 66%). On EnterpriseRAG-Bench the same change found less (76% to 73%). At half weight it helped the first and left the second as it was, and the answers were no better for it.

## Run it again

The steps are at the top of [run.ts](run.ts). It needs an empty database on a Postgres server, and the three downloads (about 230 MB). `dev` is for trying things out. We have not scored `test`, so it is still worth something. Which questions each run failed is in [results.json](results.json).
