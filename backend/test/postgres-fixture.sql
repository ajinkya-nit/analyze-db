CREATE TABLE parent(id int PRIMARY KEY);
CREATE TABLE child(id int PRIMARY KEY, parent_id int REFERENCES parent);
CREATE VIEW listing AS SELECT * FROM child;
