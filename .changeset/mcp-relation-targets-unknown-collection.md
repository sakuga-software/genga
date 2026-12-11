---
'genga': patch
---

pr: 71

MCP `list_relation_targets` and an unknown collection (GNG-45). The tool now answers "Unknown collection: <name>. Call list_collections." (404), as the other tools do. Before, it answered "Internal error. Try again later." and logged an error, so an agent tried again instead of calling `list_collections`.
