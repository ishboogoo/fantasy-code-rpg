# Workshop sign-up

`npm start` runs the sign-up server on port 3000. Node only, nothing to install.

- `POST /signup` with `{name, email, class}` signs someone up.
- `GET /list?class=house` returns the names signed up for a class.

Sign-ups are kept in `signups.json` in the data folder (`DATA_DIR`, or the current folder). Classes and their number of places are in `classes.json`.
