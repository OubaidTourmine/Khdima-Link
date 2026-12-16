# Hiring interview checks

Use the root Compose stack with the Hiring migration applied. The frontend proxy
exposes `/micro-services/hiring/api/interviews`. The paths below are relative
to this prefix. Send an Identity access token as `Authorization: Bearer <token>`.

1. Have a candidate apply to a job. As a recruiter with hiring access to that
   company, shortlist the application. This assigns the recruiter.
2. Check `GET /application/<applicationId>` as that recruiter. The initial
   state should be `NOT_SCHEDULED`.
3. Send `POST /` with a future date and the application ID. For example,

   ```json
   {
     "applicationId": 31,
     "date": "2099-01-15",
     "time": "09:30",
     "timezone": "GMT",
     "durationMinutes": 45,
     "format": "VIDEO",
     "meetingUrl": "https://example.org/meeting"
   }
   ```

   Expect HTTP 201 and an interview ID. A duplicate request should return 409.
   The supported labels PST, EST, CST, GMT and CET use fixed UTC offsets.
4. Verify the recruiter list with `GET /` and the candidate list with
   `GET /me`. Check the meeting URL with `GET /me/<interviewId>`.
   Another candidate should receive 404 for that detail request.
5. As the assigned recruiter, send `PATCH /<interviewId>` with
   `{"time":"11:00"}`, then `POST /<interviewId>/complete`. Verify that the
   interview moves to `GET /me?status=completed` for the candidate.
6. Send `POST /<interviewId>/decision` with `{"decision":"ACCEPTED"}` or
   `{"decision":"REJECTED"}`. A second decision should return 409.

## Events

Check the Notification consumer for `interview.scheduled` and either
`application.accepted` or `application.rejected` on `hireflow.events`.
Publishing is best effort after the database transaction. Legacy applications
without an Identity UUID have no event recipient.

## Tests

From `micro-services/hiring`, install dependencies with `npm ci`, generate
the Prisma client with `npx prisma generate`, and run `npm run test:interviews`.
The interview suite uses ephemeral signing keys and mocked persistence.
