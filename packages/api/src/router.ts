import { adminRouter } from "./admin/router.ts";
import { shareRouter } from "./bagikan/router.ts";
import { searchRouter } from "./cari/router.ts";
import { photoRouter } from "./foto/router.ts";
import { followRouter } from "./ikuti/router.ts";
import { lectureRouter } from "./kajian/router.ts";
import { myLecturesRouter } from "./kajianku/router.ts";
import { attendanceRouter } from "./kehadiran/router.ts";
import { confirmationRouter } from "./konfirmasi/router.ts";
import { contributionRouter } from "./lencana/router.ts";
import { notificationRouter } from "./notifikasi/router.ts";
import { osmRouter } from "./osm/router.ts";
import { speakerRouter } from "./pemateri/router.ts";
import { settingsRouter } from "./pengaturan/router.ts";
import { exceptionRouter } from "./perubahan/router.ts";
import { mapRouter } from "./peta/router.ts";
import { profileRouter } from "./profil/router.ts";
import { occurrenceRouter } from "./sesi/router.ts";
import { placeRouter } from "./tempat/router.ts";
import { editProposalRouter } from "./usulan-edit/router.ts";
import { proposalRouter } from "./usulan/router.ts";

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
  contributions: contributionRouter,
};

export type AppRouter = typeof router;
