-- Older introductions were recorded without their Discord message IDs.
ALTER TABLE member_introductions ADD COLUMN message_id TEXT;
