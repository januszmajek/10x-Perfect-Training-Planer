-- The nightly retention purge deletes proposals, and each delete cascades to the events of that proposal.
-- Without this index, every deleted proposal scans the whole events table.
create index ai_workout_proposal_events_proposal_owner_idx
  on public.ai_workout_proposal_events (proposal_id, user_id);
