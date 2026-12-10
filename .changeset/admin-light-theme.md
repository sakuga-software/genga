---
'genga': minor
---

pr: 51

A light theme for the admin (GNG-52). The admin follows the color scheme of the system, and each person can choose System, Light or Dark at the bottom of the sidebar, next to the language. The server sets the theme from the `genga-admin-theme` cookie, so the page shows in that theme with no flash. The live preview keeps the color scheme of the system. Both themes meet the WCAG 2.2 AA contrast ratios, and the admin e2e checks them with axe and on the color tokens. In the dark theme, the danger color is lighter, with dark text on it: the old red was below 4.5:1 as text and under white text.
