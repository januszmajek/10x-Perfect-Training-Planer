-- "neither" records that the owner of a custom exercise chose no push or pull. Null stays "not chosen" for custom
-- exercises. This file only adds the value, because a transaction cannot use an enum value that it adds.

alter type public.exercise_movement_pattern add value 'neither';
