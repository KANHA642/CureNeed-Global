-- Only for an empty, migrated academic demo database. No users or business records.
INSERT INTO courses (id,title,description,category,level,published,created) VALUES
('demo-research','Sample · Research basics','Plan interviews and turn customer feedback into a research brief.','Research','Beginner',1,'2026-12-14'),
('demo-design','Sample · Brand strategy','Define an audience and write a positioning statement.','Design','Beginner',1,'2026-12-14');
INSERT INTO lessons (id,course_id,title,content,position) VALUES
('demo-interviews','demo-research','Interview planning','Draft three neutral questions.',1),
('demo-brief','demo-research','Evidence summary','Group the findings into themes.',2),
('demo-position','demo-design','Positioning','Write a one-sentence promise for your audience.',1);
