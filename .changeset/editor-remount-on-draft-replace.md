---
'genga': patch
---

pr: 74

The editor shows the restored draft in every field (GNG-38). After "Restore" in the versions or "Reload their version" after a conflict, a number field kept the old value, also in an array or a block, and the next keystroke wrote it over the new draft. The fields now remount when the draft is replaced, so no input keeps a value of the old draft. The slug follows the title again when the replaced draft has the generated slug.
