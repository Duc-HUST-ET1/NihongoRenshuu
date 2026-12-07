# Progress Service

## Purpose and responsibilities
Owns learner learning history and progress tracking.

## Planned modules
The initial source layout includes `modules`, `domain`, `application`, `infrastructure`, and `interfaces`; specific modules remain to be defined.

## API boundary
Publishes progress and history operations through explicit service APIs and shared contracts.

## Data ownership
Owns its progress data and business rules. Other services must not access its database directly.

## Testing responsibility
Owns tests for progress behavior, interfaces, and service boundaries.
