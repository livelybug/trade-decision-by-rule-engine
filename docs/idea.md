我想做这样一个简单的交易辅助应用。现在我要根据若干种（可能上百种）不同的指标来判断是否要交易：<br/><br/>1. 如果第一个指标显示做空信号，第二个指标显示做多信号，第三个指标显示等待信号，那就不交易。<br/><br/>2. 假如这 3 个指标中有两个指标显示做多信号，1 个指标显示做空信号，那综合起来就是做多交易。

每个指标一行，然后每个指标有一个信号，由用户输入，有的指标有二级指标。

最后综合所有的状态 得出一个综合状态放在顶部。


# Tips
* To get a single aggregated verdict, you either (a) give each outcome rule a priority and pick the highest-priority event, or (b) do a two-phase design (recommended — see below).
github.com

* For indicators with secondary (二级) indicators, don’t flatten them manually — the library’s path helper traverses nested fact data natively:

