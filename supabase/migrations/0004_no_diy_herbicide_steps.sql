-- Content safety: removal steps no longer tell readers (often families and students) to apply herbicide themselves.
-- Each step that did now says to cut the plant and leave stump treatment to the county forest preserve district or a
-- licensed professional. Only rows still holding the original wording change, so admins' own edits are left alone.

UPDATE invasive_species
SET details = jsonb_set(details, '{eradication}', (
      SELECT jsonb_agg(CASE WHEN step = $s$For larger stems, cut close to the ground and immediately treat the cut stump (within 5 minutes) with a labeled herbicide such as triclopyr or glyphosate, following the label exactly.$s$ THEN $s$For stems too thick to pull, cut them close to the ground, then contact your county forest preserve district or a licensed professional about the stumps. Buckthorn resprouts from cut stumps, so cutting alone is not the end.$s$ ELSE step END ORDER BY n)
      FROM jsonb_array_elements_text(details->'eradication') WITH ORDINALITY AS t(step, n))),
    updated_at = now(),
    updated_by = 'content safety update'
WHERE details->'eradication' @> jsonb_build_array($s$For larger stems, cut close to the ground and immediately treat the cut stump (within 5 minutes) with a labeled herbicide such as triclopyr or glyphosate, following the label exactly.$s$::text);

UPDATE invasive_species
SET details = jsonb_set(details, '{eradication}', (
      SELECT jsonb_agg(CASE WHEN step = $s$Cut larger stems and treat stumps the same day with an aquatic-labeled herbicide where near water.$s$ THEN $s$For stems too thick to pull, cut them low, then contact your county forest preserve district or a licensed professional about the stumps, especially near water.$s$ ELSE step END ORDER BY n)
      FROM jsonb_array_elements_text(details->'eradication') WITH ORDINALITY AS t(step, n))),
    updated_at = now(),
    updated_by = 'content safety update'
WHERE details->'eradication' @> jsonb_build_array($s$Cut larger stems and treat stumps the same day with an aquatic-labeled herbicide where near water.$s$::text);

UPDATE invasive_species
SET details = jsonb_set(details, '{eradication}', (
      SELECT jsonb_agg(CASE WHEN step = $s$Cut large shrubs at the base and treat the stump immediately with a labeled herbicide.$s$ THEN $s$For large shrubs, cut them at the base, then contact your county forest preserve district or a licensed professional about the stumps, which resprout.$s$ ELSE step END ORDER BY n)
      FROM jsonb_array_elements_text(details->'eradication') WITH ORDINALITY AS t(step, n))),
    updated_at = now(),
    updated_by = 'content safety update'
WHERE details->'eradication' @> jsonb_build_array($s$Cut large shrubs at the base and treat the stump immediately with a labeled herbicide.$s$::text);

UPDATE invasive_species
SET details = jsonb_set(details, '{eradication}', (
      SELECT jsonb_agg(CASE WHEN step = $s$Cut large vines near the ground and again at head height; treat lower cut stem with a labeled herbicide.$s$ THEN $s$For large vines, cut them near the ground and again at head height so the upper vine dies, then contact your county forest preserve district or a licensed professional about the rooted stump.$s$ ELSE step END ORDER BY n)
      FROM jsonb_array_elements_text(details->'eradication') WITH ORDINALITY AS t(step, n))),
    updated_at = now(),
    updated_by = 'content safety update'
WHERE details->'eradication' @> jsonb_build_array($s$Cut large vines near the ground and again at head height; treat lower cut stem with a labeled herbicide.$s$::text);
