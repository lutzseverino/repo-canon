---
name: t3-code
description: Title every T3 Code thread you lead at startup and on role changes, even for short questions.
disable-model-invocation: false
---

In T3 Code, title each thread you lead with `t3_thread_update` before
anything except loading skills. Repeat when your role changes.

Use `skill: subject` when your role is orchestrate, grilling, studio or
review. Otherwise use `chat: subject`, even for a short question.

Title agents you launch the same way for their roles. Child agents never
rename themselves.
