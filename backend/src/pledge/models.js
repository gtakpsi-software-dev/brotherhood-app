const mongoose = require('mongoose');

const { ObjectId, Mixed } = mongoose.Schema.Types;

const AUDIENCES = ['all', 'selected', 'groups'];
const SUBMISSION_TYPES = ['none', 'link', 'file', 'text', 'any'];
const SUBMISSION_STATUSES = ['submitted', 'approved', 'returned'];
const SESSION_KINDS = ['resume', 'interview', 'presentation', 'coldCall', 'other'];
const SESSION_STATUSES = ['draft', 'live', 'closed'];
const PAIR_STATUSES = ['assigned', 'scheduled', 'done'];
const QUESTION_TYPES = ['choice', 'rating', 'text', 'yesno'];

const fileSchema = new mongoose.Schema(
  {
    fileId: { type: ObjectId, required: true },
    filename: { type: String, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
  },
  { _id: false }
);

const linkSchema = new mongoose.Schema({ label: { type: String, default: '' }, url: { type: String, required: true } }, { _id: false });

const groupSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  pledgeIds: { type: [{ type: ObjectId, ref: 'User' }], default: [] },
});

const taskSchema = new mongoose.Schema(
  {
    termId: { type: ObjectId, ref: 'FeedbackTerm', required: true },
    title: { type: String, required: true, trim: true },
    brief: { type: String, default: '' },
    links: { type: [linkSchema], default: [] },
    attachment: { type: fileSchema, default: null },
    audience: { type: String, enum: AUDIENCES, default: 'all' },
    pledgeIds: { type: [{ type: ObjectId, ref: 'User' }], default: [] },
    groups: { type: [groupSchema], default: [] },
    dueAt: { type: Date, default: null },
    submission: { type: String, enum: SUBMISSION_TYPES, default: 'none' },
    groupSubmission: { type: Boolean, default: false },
    points: { type: Number, default: null },
    archived: { type: Boolean, default: false },
    createdBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

taskSchema.index({ termId: 1, dueAt: 1 });

const submissionSchema = new mongoose.Schema(
  {
    taskId: { type: ObjectId, ref: 'PledgeTask', required: true },
    termId: { type: ObjectId, ref: 'FeedbackTerm', required: true },
    pledgeId: { type: ObjectId, ref: 'User', default: null },
    groupId: { type: ObjectId, default: null },
    link: { type: String, default: '' },
    text: { type: String, default: '' },
    file: { type: fileSchema, default: null },
    submittedAt: { type: Date, required: true },
    submittedBy: { type: ObjectId, ref: 'User', required: true },
    late: { type: Boolean, default: false },
    status: { type: String, enum: SUBMISSION_STATUSES, default: 'submitted' },
    reviewComment: { type: String, default: '' },
    reviewedBy: { type: ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

submissionSchema.index({ taskId: 1, pledgeId: 1 }, { unique: true, partialFilterExpression: { pledgeId: { $type: 'objectId' } } });
submissionSchema.index({ taskId: 1, groupId: 1 }, { unique: true, partialFilterExpression: { groupId: { $type: 'objectId' } } });
submissionSchema.index({ termId: 1, status: 1 });
submissionSchema.index({ 'file.fileId': 1 }, { sparse: true });

const sectionSchema = new mongoose.Schema({ key: { type: String, required: true }, label: { type: String, required: true, trim: true } }, { _id: false });

const sessionSchema = new mongoose.Schema(
  {
    termId: { type: ObjectId, ref: 'FeedbackTerm', required: true },
    title: { type: String, required: true, trim: true },
    kind: { type: String, enum: SESSION_KINDS, default: 'other' },
    sections: { type: [sectionSchema], default: [] },
    pledgeIds: { type: [{ type: ObjectId, ref: 'User' }], default: [] },
    scribeIds: { type: [{ type: ObjectId, ref: 'User' }], default: [] },
    status: { type: String, enum: SESSION_STATUSES, default: 'draft' },
    showNotes: { type: Boolean, default: false },
    currentPledgeId: { type: ObjectId, ref: 'User', default: null },
    createdBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

sessionSchema.index({ termId: 1, createdAt: -1 });

const sheetSchema = new mongoose.Schema(
  {
    sessionId: { type: ObjectId, ref: 'FeedbackSession', required: true },
    pledgeId: { type: ObjectId, ref: 'User', required: true },
    rev: { type: Number, default: 0 },
    sections: { type: Mixed, default: () => ({}) },
    leases: { type: Mixed, default: () => ({}) },
    summary: {
      type: new mongoose.Schema(
        {
          text: { type: String, default: '' },
          source: { type: String, enum: ['manual', 'ai'], default: 'manual' },
          editedBy: { type: ObjectId, ref: 'User', default: null },
          updatedAt: { type: Date, default: null },
        },
        { _id: false }
      ),
      default: null,
    },
    releasedAt: { type: Date, default: null },
  },
  { collection: 'feedbacksessionsheets', versionKey: false, minimize: false }
);

sheetSchema.index({ sessionId: 1, pledgeId: 1 }, { unique: true });
sheetSchema.index({ pledgeId: 1, releasedAt: 1 });

const questionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true, trim: true },
    type: { type: String, enum: QUESTION_TYPES, required: true },
    options: { type: [String], default: undefined },
    required: { type: Boolean, default: false },
  },
  { _id: false }
);

const roundSchema = new mongoose.Schema(
  {
    termId: { type: ObjectId, ref: 'FeedbackTerm', required: true },
    title: { type: String, required: true, trim: true },
    dueAt: { type: Date, default: null },
    formQuestions: { type: [questionSchema], default: [] },
    points: { type: Number, default: null },
    createdBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

roundSchema.index({ termId: 1, createdAt: -1 });

const pairSchema = new mongoose.Schema(
  {
    roundId: { type: ObjectId, ref: 'MockInterviewRound', required: true },
    termId: { type: ObjectId, ref: 'FeedbackTerm', required: true },
    pledgeId: { type: ObjectId, ref: 'User', required: true },
    brotherId: { type: ObjectId, ref: 'User', required: true },
    notes: { type: String, default: '' },
    status: { type: String, enum: PAIR_STATUSES, default: 'assigned' },
    feedback: {
      type: new mongoose.Schema({ answers: { type: Mixed, default: () => ({}) }, submittedAt: Date, updatedAt: Date }, { _id: false, minimize: false }),
      default: null,
    },
    releasedAt: { type: Date, default: null },
    createdBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

pairSchema.index({ roundId: 1, pledgeId: 1 }, { unique: true });
pairSchema.index({ brotherId: 1, termId: 1 });
pairSchema.index({ pledgeId: 1, termId: 1 });

const PledgeTask = mongoose.model('PledgeTask', taskSchema);
const PledgeTaskSubmission = mongoose.model('PledgeTaskSubmission', submissionSchema);
const FeedbackSession = mongoose.model('FeedbackSession', sessionSchema);
const FeedbackSessionSheet = mongoose.model('FeedbackSessionSheet', sheetSchema);
const MockInterviewRound = mongoose.model('MockInterviewRound', roundSchema);
const MockInterviewPair = mongoose.model('MockInterviewPair', pairSchema);

module.exports = {
  PledgeTask,
  PledgeTaskSubmission,
  FeedbackSession,
  FeedbackSessionSheet,
  MockInterviewRound,
  MockInterviewPair,
  AUDIENCES,
  SUBMISSION_TYPES,
  SUBMISSION_STATUSES,
  SESSION_KINDS,
  SESSION_STATUSES,
  PAIR_STATUSES,
  QUESTION_TYPES,
};
