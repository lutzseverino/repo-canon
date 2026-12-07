# Later rounds

Read this in round 2 or later, before launching either axis.

Give both axes the installed review policy's three-check scope. Supply earlier
open findings, the last reviewed head's SHA,
`git diff <last-reviewed-head> <current-head>` for regressions, and realistic
host or adopter input samples for checking acceptance criteria. Use the full
change only as context for those checks. Spec's contract check against its
issue stays within that scope.

File observations outside that scope under planning's Findings exception and
list each as a Filed row. In a factory run, return them for host filing and
identify each returned finding in its Filed row; link an existing issue for a
recurrence.

Before sorting the remaining findings, compare each one's criterion with every
finding in the immediately preceding round. Sort a match as **contract**
before considering its size; `Criterion: none` never matches. Its grill
question asks what gives way under that criterion, citing the prior review and
criterion. Sort the rest under step 2.
