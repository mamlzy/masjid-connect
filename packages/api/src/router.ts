import { adminRouter } from "./admin/router.ts";
import { attendanceRouter } from "./attendance/router.ts";
import { myContributionsRouter } from "./badge/router.ts";
import { confirmationRouter } from "./confirmation/router.ts";
import { editProposalRouter } from "./edit-proposal/router.ts";
import { exceptionRouter } from "./exception/router.ts";
import { followRouter } from "./follow/router.ts";
import { lectureRouter } from "./lecture/router.ts";
import { mapRouter } from "./map/router.ts";
import { myLecturesRouter } from "./my-lectures/router.ts";
import { notificationRouter } from "./notification/router.ts";
import { occurrenceRouter } from "./occurrence/router.ts";
import { osmRouter } from "./osm/router.ts";
import { photoRouter } from "./photo/router.ts";
import { placeRouter } from "./place/router.ts";
import { profileRouter } from "./profile/router.ts";
import { proposalRouter } from "./proposal/router.ts";
import { searchRouter } from "./search/router.ts";
import { settingsRouter } from "./settings/router.ts";
import { shareRouter } from "./share/router.ts";
import { speakerRouter } from "./speaker/router.ts";

export const router = {
  map: mapRouter,
  place: placeRouter,
  osm: osmRouter,
  profile: profileRouter,
  search: searchRouter,
  speaker: speakerRouter,
  follow: followRouter,
  myLectures: myLecturesRouter,
  attendance: attendanceRouter,
  occurrence: occurrenceRouter,
  share: shareRouter,
  lecture: lectureRouter,
  proposal: proposalRouter,
  confirmation: confirmationRouter,
  settings: settingsRouter,
  admin: adminRouter,
  exception: exceptionRouter,
  notification: notificationRouter,
  editProposal: editProposalRouter,
  photo: photoRouter,
  myContributions: myContributionsRouter,
};

export type AppRouter = typeof router;
