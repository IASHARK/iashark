-- IASHARK - point de départ « citations par les IA » mesuré le 05/12/2026.
-- ChatGPT sans compte ; Google et Bing en recherche classique.
-- À lancer APRÈS la migration 0080_geo_citations.sql, dans l'éditeur SQL Supabase. Relançable : un doublon
-- (même date, même IA, même question) est ignoré.
-- Rien n'est ajouté au-delà de ce qui a été relevé ce jour-là : les cases vides restent vides (null).

insert into public.geo_citations (date, ia, question, langue, cite, position, concurrents, note) values
  ('2026-12-05', 'ChatGPT', 'C''est quoi IASHARK, fiable ?', 'fr', true, null, null,
   'Cité, mais prix périmés (6,99 €/sem, 19,95 €/mois, 199 €/an, essai 7 j) et verdict « fiabilité non démontrée ». ChatGPT sans compte.'),
  ('2026-12-05', 'ChatGPT', 'Meilleurs sites de pronostics foot avec probabilités', 'fr', false, null, 'Forebet, Betimate, Footlab AI, StatsAI',
   'Non cité. ChatGPT sans compte.'),
  ('2026-12-05', 'ChatGPT', 'Probabilités Ligue 1 du jour', 'fr', false, null, null,
   'Non cité. ChatGPT sans compte.'),
  ('2026-12-05', 'ChatGPT', 'Pronostic Lens Le Havre', 'fr', false, null, 'Pronos365, Forebet',
   'Non cité. ChatGPT sans compte.'),
  ('2026-12-05', 'ChatGPT', 'Football prediction sites model vs bookmaker odds', 'en', false, null, 'Forebet, Oddsbook, Betimate',
   'Non cité. ChatGPT sans compte.'),
  ('2026-12-05', 'Google', 'site pronostics foot probabilités modèle statistique', 'fr', true, '1er', null,
   'Recherche Google classique.'),
  ('2026-12-05', 'Bing', 'IASHARK pronostics foot', 'fr', true, '1er et 2e', null,
   'Recherche Bing classique.')
on conflict (date, ia, question) do nothing;
