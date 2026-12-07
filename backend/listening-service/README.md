# Listening Service

## Purpose and responsibilities
Owns listening practice content and the service behavior needed to deliver listening activities.

## Planned modules
The initial source layout includes `modules`, `domain`, `application`, `infrastructure`, and `interfaces`; specific modules remain to be defined.

## API boundary
Publishes listening operations through explicit service APIs and shared contracts.

## Data ownership
Owns its listening data and business rules. Other services must not access its database directly.

## Testing responsibility
Owns tests for listening behavior, interfaces, and service boundaries.
