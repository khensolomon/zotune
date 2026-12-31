-- "Former member": what a deleted account leaves behind that is kept (who
-- gave a level, who changed a setting, and later reviewed suggestions) is
-- moved to this row, so the history stays whole without naming anyone.
-- id 0 is never handed out and never signs in.
INSERT OR IGNORE INTO users (id, name, status) VALUES (0, 'Former member', 'suspended');
