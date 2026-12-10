// Election configuration (per the feedback: 1 election / 1 contest / 3 fixed candidates)
// There is no admin dashboard: the deploy script reads these values and passes them to the constructor.
module.exports = {
  name: "CS173 Mock Election 2026",
  candidates: ["Candidate A", "Candidate B", "Candidate C"], // exactly 3

  // Voting period (can be overridden with environment variables)
  //  - START_DELAY_SEC : seconds after deployment until voting opens
  //  - DURATION_SEC    : how long voting stays open, in seconds
  //  - START_TIME / END_TIME : explicit unix timestamps (if both are set, the two values above are ignored)
  startDelaySec: 30,
  durationSec: 60 * 60,
};
