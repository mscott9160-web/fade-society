# Phone testing log

Issues found by the automated phone tests (`.github/workflows/phone-tests.yml`) and what was done about them. The tests run on simulated phones with demo data. Sign-in, the barber screens, and the live database are not covered.

## Status

| Platform | Latest finished run | Result |
| --- | --- | --- |
| Android | [50104321732](https://github.com/mscott9160-web/fade-society/actions/runs/50104321732), commit `d314751` | Passed |
| iPhone | [50104321732](https://github.com/mscott9160-web/fade-society/actions/runs/50104321732), commit `d314751` | Failed because of test problems (issues 8 and 9); both flows passed in the run before |

The fixes for issues 8 and 9 are checked by the next run.

## Issues

| # | Platform | Issue | Cause | Fix | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Android | Clock and battery icons were white on cream in light mode | The app did not set a status bar style | Follow the app theme (`b92ccf6`) | Confirmed in Android screenshots |
| 2 | Android | Confirmation message was hard to read | Text color did not suit the dark card | Use the card's own text color, with a contrast test (`82855fa`) | Confirmed in Android and iPhone screenshots |
| 3 | iPhone | Tests stopped before opening the app | The test driver exceeded its 3-minute start limit | Raise the limit to 10 minutes and start the simulator before the build (`b9bd143`) | Confirmed: the next run started the tests |
| 4 | iPhone | Tapping Messages just after launch left the app on Home | Likely the splash animation covering the screen and blocking taps; not proven | Let taps pass through the animation (`23d85da`) | Passed: the same early tap worked on the next run |
| 5 | iPhone | VoiceOver label read "tab 1 of 13" with five tabs | The default label counts hidden screens | Set the label from the visible tabs (`23d85da`) | Confirmed: the test checks for "4 of 5" |
| 6 | Android | Settings describes VoiceOver and "your iPhone settings" | The wording is the same on every platform | Name the right screen reader on each platform | Confirmed in Android and iPhone screenshots |
| 7 | iPhone | Settings switches sat too high in their rows | iOS pins switches to the top of the row by default | Center the switches | Confirmed in iPhone screenshots |
| 8 | iPhone | Booking test opened Messages instead of the review step | Test problem: the button was half under the tab bar, so the tap hit the tab. It depends on how many times are left that day | Center buttons before tapping and check that the review step opened | Waiting for a test run |
| 9 | iPhone | Dark mode test passed although dark mode was never turned on | Test problem: it tapped the label, not the switch, and did not check the result | Tap the switch itself and check that it is on | Waiting for a test run |
