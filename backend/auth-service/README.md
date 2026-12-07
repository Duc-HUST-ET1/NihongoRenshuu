# Auth Service

## Purpose and responsibilities
Owns user authentication and identity related responsibilities for the platform.

## Planned modules
The initial source layout includes `modules`, `domain`, `application`, `infrastructure`, and `interfaces`. Specific modules remain to be defined.

## API boundary
Publishes authentication related operations through explicit service APIs and shared contracts.

## Data ownership
Owns its authentication data and business rules. Other services must not access its database directly.

## Testing responsibility
Owns tests for its domain behavior, application flows, interfaces, and service boundaries.
