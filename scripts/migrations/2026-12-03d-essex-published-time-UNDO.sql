-- UNDO of 2026-12-03d (ENTRY 898 (4)): the Essex row back to no publish time.
UPDATE public.editorials SET published_time = NULL WHERE slug = '2ni6zpg1vb' AND published_time = '2026-11-30T19:57:12Z';
