# Adding the Lake and Cook County plant lists later

You can hand over a list of invasive plants at any time. Nothing from this goes public until a person approves it.

## Option A: you give me the list
Send the plants (one per line is enough). Optional per line: `Scientific name, Common name, tier` (tier 1 = priority removal, 2 = contain, 3 = monitor).
I run the script below and give you the file to review.

## Option B: run it yourself
1. Put the plants in a text file, e.g. `cook-plants.txt`:
   ```
   # scientific name, common name, tier
   Rhamnus cathartica, Common buckthorn, 1
   Alliaria petiolata, Garlic mustard, 1
   Phragmites australis, Common reed
   ```
2. Draft the details with Claude (needs `ANTHROPIC_API_KEY` in `.env`, costs well under a cent per plant):
   `node --env-file=.env scripts/seed-plants.mjs draft cook-plants.txt cook-il > cook-draft.json`
3. **Review `cook-draft.json`.** Check names, tiers, removal steps and disposal against the county's own list (Lake County Forest Preserves, Forest Preserves of Cook County, Illinois Invasive Species Council). Fix anything wrong.
4. Load it as drafts: `node --env-file=.env scripts/seed-plants.mjs load cook-draft.json cook-il`
5. In the app: **Admin → Plants** (choose the county), open each plant, read it, set **Approved**. Then mark the county **verified** in Admin → County once the whole list is reviewed.

Plants already on the county's list are left alone. The county ids are `lake-il` and `cook-il`.

## Option C: ask Claude (chat) to write the file
Paste this, then your list:

> You are helping a school biodiversity app for northern Illinois. For each invasive plant I list for {County} County, IL, return a JSON array. Each item must have exactly these fields: scientificName, commonName, tier (1, 2 or 3), family, habitat, origin, introduced, identification, bestTiming, spread, impact (array of short strings), pros (array, may be empty), cons (array), eradication (array of safe steps for non-experts with no major tools: hand pulling, loppers, gloves, bagging; never herbicide, burning or power equipment, and say to contact the forest preserve for large infestations), disposal, biodiversity, contentStatus ("draft"). Plain language, 8th-grade level. Leave a field empty rather than guess. Return only the JSON.

Save the answer as `cook-draft.json` and continue from step 3.
