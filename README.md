# Delivery apps (working name)

Dispatch and driver apps for local delivery companies, plus the platform admin page. Plain HTML, CSS and JS.
All data goes through the delivery project's server functions, which check who is calling.
`shared/config.js` holds only the public (publishable) key. Never put a secret key here.

Postal area outlines (`shared/ns-fsa.geojson`): Statistics Canada, 2021 Census cartographic boundary files,
forward sortation areas. Contains information licensed under the Open Government Licence - Canada.
Geist font: SIL Open Font License (`shared/fonts/OFL-Geist.txt`).
