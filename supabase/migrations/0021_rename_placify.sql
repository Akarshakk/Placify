-- The product is now called Placify. Rename it in text already stored in the database:
-- the built-in reminder email's link and the seeded quiz evidence titles students see on their profile.
update public.email_templates
   set html = replace(html, 'Open Quasar', 'Open Placify')
 where html like '%Open Quasar%';

update public.evidence
   set title = replace(title, 'Quasar quiz:', 'Placify quiz:')
 where type = 'quiz' and title like 'Quasar quiz:%';
