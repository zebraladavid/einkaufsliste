-- =====================================================================
-- Startdaten: Lidl, E-Center, dm inkl. Laufweg und Start-Wörterbuch.
-- Nach schema.sql ausführen. Mehrfaches Ausführen ist unschädlich.
-- =====================================================================

insert into public.stores (name, slug, aliases, color, sort_order) values
  ('Lidl',     'lidl',     array['lidl'],                                   '#0050aa', 1),
  ('E-Center', 'e-center', array['e-center','e center','ecenter','edeka'], '#ffd400', 2),
  ('dm',       'dm',       array['dm','d m','de em'],                       '#e4007f', 3)
on conflict (slug) do nothing;

-- Laufweg-Kategorien --------------------------------------------------
with cats(slug, name, pos) as (values
  ('lidl', 'Obst & Gemüse',            1),
  ('lidl', 'Backwaren',                2),
  ('lidl', 'Kühlregal',                3),
  ('lidl', 'Fleisch & Wurst',          4),
  ('lidl', 'Trockensortiment',         5),
  ('lidl', 'Süßes & Snacks',           6),
  ('lidl', 'Getränke',                 7),
  ('lidl', 'Tiefkühl',                 8),
  ('lidl', 'Haushalt & Drogerie',      9),

  ('e-center', 'Obst & Gemüse',        1),
  ('e-center', 'Bäckerei',             2),
  ('e-center', 'Fleisch- & Käsetheke', 3),
  ('e-center', 'Kühlregal',            4),
  ('e-center', 'Konserven & Trockenware', 5),
  ('e-center', 'Gewürze & Backen',     6),
  ('e-center', 'Süßes & Snacks',       7),
  ('e-center', 'Getränke',             8),
  ('e-center', 'Tiefkühl',             9),
  ('e-center', 'Drogerie & Haushalt', 10),

  ('dm', 'Haushalt & Papier',          1),
  ('dm', 'Körperpflege',               2),
  ('dm', 'Kosmetik',                   3),
  ('dm', 'Gesundheit',                 4),
  ('dm', 'Baby',                       5),
  ('dm', 'Lebensmittel',               6)
)
insert into public.categories (store_id, name, sort_order)
select s.id, c.name, c.pos
from cats c
join public.stores s on s.slug = c.slug
where not exists (
  select 1 from public.categories x where x.store_id = s.id and x.name = c.name
);

-- Start-Wörterbuch ----------------------------------------------------
with m(term, display_name, slug, category) as (values
  ('milch',        'Milch',        'lidl', 'Kühlregal'),
  ('butter',       'Butter',       'lidl', 'Kühlregal'),
  ('joghurt',      'Joghurt',      'lidl', 'Kühlregal'),
  ('käse',         'Käse',         'lidl', 'Kühlregal'),
  ('eier',         'Eier',         'lidl', 'Kühlregal'),
  ('quark',        'Quark',        'lidl', 'Kühlregal'),
  ('sahne',        'Sahne',        'lidl', 'Kühlregal'),
  ('bananen',      'Bananen',      'lidl', 'Obst & Gemüse'),
  ('äpfel',        'Äpfel',        'lidl', 'Obst & Gemüse'),
  ('tomaten',      'Tomaten',      'lidl', 'Obst & Gemüse'),
  ('gurke',        'Gurke',        'lidl', 'Obst & Gemüse'),
  ('zwiebeln',     'Zwiebeln',     'lidl', 'Obst & Gemüse'),
  ('kartoffeln',   'Kartoffeln',   'lidl', 'Obst & Gemüse'),
  ('paprika',      'Paprika',      'lidl', 'Obst & Gemüse'),
  ('salat',        'Salat',        'lidl', 'Obst & Gemüse'),
  ('brot',         'Brot',         'lidl', 'Backwaren'),
  ('brötchen',     'Brötchen',     'lidl', 'Backwaren'),
  ('toast',        'Toast',        'lidl', 'Backwaren'),
  ('hackfleisch',  'Hackfleisch',  'lidl', 'Fleisch & Wurst'),
  ('wurst',        'Wurst',        'lidl', 'Fleisch & Wurst'),
  ('nudeln',       'Nudeln',       'lidl', 'Trockensortiment'),
  ('reis',         'Reis',         'lidl', 'Trockensortiment'),
  ('mehl',         'Mehl',         'lidl', 'Trockensortiment'),
  ('zucker',       'Zucker',       'lidl', 'Trockensortiment'),
  ('kaffee',       'Kaffee',       'lidl', 'Trockensortiment'),
  ('schokolade',   'Schokolade',   'lidl', 'Süßes & Snacks'),
  ('chips',        'Chips',        'lidl', 'Süßes & Snacks'),
  ('wasser',       'Wasser',       'lidl', 'Getränke'),
  ('pizza',        'Pizza',        'lidl', 'Tiefkühl'),
  ('eis',          'Eis',          'lidl', 'Tiefkühl'),

  ('frischkäse',   'Frischkäse',   'e-center', 'Kühlregal'),
  ('aufschnitt',   'Aufschnitt',   'e-center', 'Fleisch- & Käsetheke'),
  ('gewürze',      'Gewürze',      'e-center', 'Gewürze & Backen'),
  ('backpulver',   'Backpulver',   'e-center', 'Gewürze & Backen'),
  ('bier',         'Bier',         'e-center', 'Getränke'),
  ('wein',         'Wein',         'e-center', 'Getränke'),

  ('klopapier',      'Klopapier',      'dm', 'Haushalt & Papier'),
  ('toilettenpapier','Toilettenpapier','dm', 'Haushalt & Papier'),
  ('küchenrolle',    'Küchenrolle',    'dm', 'Haushalt & Papier'),
  ('taschentücher',  'Taschentücher',  'dm', 'Haushalt & Papier'),
  ('spülmittel',     'Spülmittel',     'dm', 'Haushalt & Papier'),
  ('waschmittel',    'Waschmittel',    'dm', 'Haushalt & Papier'),
  ('müllbeutel',     'Müllbeutel',     'dm', 'Haushalt & Papier'),
  ('zahnpasta',      'Zahnpasta',      'dm', 'Körperpflege'),
  ('zahnbürste',     'Zahnbürste',     'dm', 'Körperpflege'),
  ('duschgel',       'Duschgel',       'dm', 'Körperpflege'),
  ('shampoo',        'Shampoo',        'dm', 'Körperpflege'),
  ('deo',            'Deo',            'dm', 'Körperpflege'),
  ('rasierer',       'Rasierer',       'dm', 'Körperpflege'),
  ('wattepads',      'Wattepads',      'dm', 'Kosmetik'),
  ('make-up entferner','Make-up Entferner','dm','Kosmetik'),
  ('pflaster',       'Pflaster',       'dm', 'Gesundheit'),
  ('vitamine',       'Vitamine',       'dm', 'Gesundheit'),
  ('windeln',        'Windeln',        'dm', 'Baby')
)
insert into public.item_mappings (term, display_name, store_id, category_id, use_count)
select m.term, m.display_name, s.id, c.id, 0
from m
join public.stores s on s.slug = m.slug
left join public.categories c on c.store_id = s.id and c.name = m.category
on conflict (term) do nothing;
