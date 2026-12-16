
-- CreateTable
CREATE TABLE `Department` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `email` VARCHAR(254) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Department_code_key`(`code`),
    INDEX `Department_deletedAt_idx`(`deletedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Role` (
    `id` VARCHAR(191) NOT NULL,
    `code` ENUM('QA', 'QA_HEAD', 'USER_DEPT', 'USER_HEAD', 'FACTORY_MGR', 'PRESDIR', 'ADMIN') NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Role_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `User` (
    `id` VARCHAR(191) NOT NULL,
    `employeeNo` VARCHAR(191) NULL,
    `name` VARCHAR(191) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `jobTitle` VARCHAR(191) NOT NULL,
    `departmentId` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `lastLoginAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `User_employeeNo_key`(`employeeNo`),
    UNIQUE INDEX `User_email_key`(`email`),
    INDEX `User_departmentId_idx`(`departmentId`),
    INDEX `User_deletedAt_idx`(`deletedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `UserRole` (
    `userId` VARCHAR(191) NOT NULL,
    `roleId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `UserRole_roleId_idx`(`roleId`),
    PRIMARY KEY (`userId`, `roleId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `NonConformanceDetail` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `NonConformanceDetail_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductCategory` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `ProductCategory_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `InitialDocument` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `InitialDocument_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Customer` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Customer_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Part` (
    `id` VARCHAR(191) NOT NULL,
    `internalPartNo` VARCHAR(191) NOT NULL,
    `customerPartNo` VARCHAR(191) NULL,
    `name` VARCHAR(191) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Part_internalPartNo_key`(`internalPartNo`),
    INDEX `Part_customerPartNo_idx`(`customerPartNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RecipientGroup` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `roleCodes` JSON NOT NULL,
    `extraEmails` JSON NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `RecipientGroup_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `EmailTemplate` (
    `id` VARCHAR(191) NOT NULL,
    `type` ENUM('CLAIM_REVIEW_REQUEST', 'CLAIM_REVISION_REQUEST', 'NEW_CUSTOMER_CLAIM', 'CPAR_REQUEST', 'CPAR_CANCELLED', 'CLAIM_IGNORATION', 'CPAR_DAILY_REMINDER', 'CPAR_REVIEW_REQUEST', 'CPAR_REVIEW_REMINDER', 'CPAR_REVISION_REQUEST', 'CPAR_APPROVED', 'CPAR_EVIDENCE_REQUEST', 'MONITORING_EVIDENCE_REQUEST', 'MONITORING_WEEKLY_REMINDER', 'CAPA_NOT_EFFECTIVE', 'MONITORING_FINISHED') NOT NULL,
    `subject` VARCHAR(300) NOT NULL,
    `heading` VARCHAR(300) NOT NULL,
    `bodyIntro` TEXT NOT NULL,
    `ctaLabel` VARCHAR(191) NOT NULL DEFAULT 'Open in portal',
    `recipientGroupId` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `EmailTemplate_type_key`(`type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Claim` (
    `id` VARCHAR(191) NOT NULL,
    `claimNo` VARCHAR(191) NULL,
    `status` ENUM('DRAFT', 'PENDING_QA_HEAD_REVIEW', 'REVISION_REQUESTED', 'PUBLISHED', 'IGNORED', 'CPAR_ISSUED', 'CPAR_IN_PROGRESS', 'CPAR_UNDER_VERIFICATION', 'CPAR_REVISION', 'CPAR_APPROVED', 'CAPA_MONITORING', 'VERIFIED_CLOSED') NOT NULL DEFAULT 'DRAFT',
    `type` ENUM('OFFICIAL', 'NON_OFFICIAL', 'INFORMATION_ONLY') NULL,
    `dateOfOccurrence` DATETIME(3) NULL,
    `shiftOfOccurrence` ENUM('MORNING', 'NIGHT') NULL,
    `dateOfReceived` DATETIME(3) NULL,
    `shiftOfReceived` ENUM('MORNING', 'NIGHT') NULL,
    `failurePlace` VARCHAR(191) NOT NULL DEFAULT '',
    `failurePlaceType` ENUM('REGULAR', 'DOMESTIC', 'EXPORT', 'SERVICE_PART') NULL,
    `problemOrigin` ENUM('INTERNAL', 'EXTERNAL') NULL,
    `contactPerson` VARCHAR(191) NOT NULL DEFAULT '',
    `contactEmail` VARCHAR(191) NOT NULL DEFAULT '',
    `contactPhone` VARCHAR(191) NOT NULL DEFAULT '',
    `internalPartNo` VARCHAR(191) NOT NULL DEFAULT '',
    `customerPartNo` VARCHAR(191) NOT NULL DEFAULT '',
    `partName` VARCHAR(191) NOT NULL DEFAULT '',
    `productCategoryId` VARCHAR(191) NULL,
    `originPlantType` ENUM('NID', 'PASSTHROUGH', 'VENDOR_SUBCON') NULL,
    `originPlantDetail` VARCHAR(191) NULL,
    `occurrence` ENUM('FIRST_TIME', 'SECOND_TIME', 'THIRD_OR_MORE') NULL,
    `ncDetailId` VARCHAR(191) NULL,
    `customerId` VARCHAR(191) NULL,
    `abnormalSource` VARCHAR(191) NOT NULL DEFAULT '',
    `qualityProblem` TEXT NOT NULL,
    `lotNo` VARCHAR(191) NOT NULL DEFAULT '',
    `kanbanNo` VARCHAR(191) NOT NULL DEFAULT '',
    `injectionDate` DATETIME(3) NULL,
    `assemblyDate` DATETIME(3) NULL,
    `deliveryDate` DATETIME(3) NULL,
    `suspectedProcessLine` VARCHAR(191) NOT NULL DEFAULT '',
    `draftSavedAt` DATETIME(3) NULL,
    `submittedAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewComment` TEXT NULL,
    `publishedAt` DATETIME(3) NULL,
    `ignorationReason` TEXT NULL,
    `ignoredAt` DATETIME(3) NULL,
    `ignoredById` VARCHAR(191) NULL,
    `closedAt` DATETIME(3) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Claim_claimNo_key`(`claimNo`),
    INDEX `Claim_status_idx`(`status`),
    INDEX `Claim_type_idx`(`type`),
    INDEX `Claim_createdById_idx`(`createdById`),
    INDEX `Claim_dateOfOccurrence_idx`(`dateOfOccurrence`),
    INDEX `Claim_internalPartNo_idx`(`internalPartNo`),
    INDEX `Claim_deletedAt_idx`(`deletedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClaimPart` (
    `id` VARCHAR(191) NOT NULL,
    `claimId` VARCHAR(191) NOT NULL,
    `side` ENUM('STANDARD', 'ACTUAL') NOT NULL,
    `photoCaption` VARCHAR(300) NULL,
    `partName` VARCHAR(191) NOT NULL DEFAULT '',
    `nidPartNo` VARCHAR(191) NOT NULL DEFAULT '',
    `qty` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `qtyUnit` ENUM('PCS', 'BOX') NOT NULL DEFAULT 'PCS',
    `dimensionItem` VARCHAR(300) NULL,
    `appearanceItem` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `ClaimPart_claimId_idx`(`claimId`),
    UNIQUE INDEX `ClaimPart_claimId_side_key`(`claimId`, `side`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Cpar` (
    `id` VARCHAR(191) NOT NULL,
    `claimId` VARCHAR(191) NOT NULL,
    `cparNo` VARCHAR(191) NOT NULL,
    `responsibilityType` ENUM('CFT', 'USER_DEPT') NOT NULL,
    `responsibleDeptId` VARCHAR(191) NOT NULL,
    `userHeadVerifierId` VARCHAR(191) NULL,
    `dueDate` DATETIME(3) NOT NULL,
    `issuedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `cycle` INTEGER NOT NULL DEFAULT 1,
    `status` ENUM('ISSUED', 'IN_PROGRESS', 'UNDER_VERIFICATION', 'REVISION', 'APPROVED', 'MONITORING', 'CLOSED') NOT NULL DEFAULT 'ISSUED',
    `submittedAt` DATETIME(3) NULL,
    `approvedAt` DATETIME(3) NULL,
    `closedAt` DATETIME(3) NULL,
    `cancelledAt` DATETIME(3) NULL,
    `cancelledById` VARCHAR(191) NULL,
    `cancelReason` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Cpar_cparNo_key`(`cparNo`),
    INDEX `Cpar_claimId_idx`(`claimId`),
    INDEX `Cpar_status_idx`(`status`),
    INDEX `Cpar_responsibleDeptId_idx`(`responsibleDeptId`),
    INDEX `Cpar_userHeadVerifierId_idx`(`userHeadVerifierId`),
    INDEX `Cpar_dueDate_idx`(`dueDate`),
    INDEX `Cpar_cancelledAt_idx`(`cancelledAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CparCftMember` (
    `cparId` VARCHAR(191) NOT NULL,
    `departmentId` VARCHAR(191) NOT NULL,

    INDEX `CparCftMember_departmentId_idx`(`departmentId`),
    PRIMARY KEY (`cparId`, `departmentId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CparInitialDocument` (
    `cparId` VARCHAR(191) NOT NULL,
    `initialDocumentId` VARCHAR(191) NOT NULL,
    `fulfilledAt` DATETIME(3) NULL,
    `picId` VARCHAR(191) NULL,

    INDEX `CparInitialDocument_initialDocumentId_idx`(`initialDocumentId`),
    INDEX `CparInitialDocument_picId_idx`(`picId`),
    PRIMARY KEY (`cparId`, `initialDocumentId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CparSection` (
    `id` VARCHAR(191) NOT NULL,
    `cparId` VARCHAR(191) NOT NULL,
    `key` ENUM('PROBLEM_DESCRIPTION', 'TEMPORARY_ACTION', 'PROCESS_FLOW', 'ROOT_CAUSE_OCCURRENCE', 'ROOT_CAUSE_OUTFLOW', 'PERMANENT_COUNTERMEASURE', 'STANDARDIZATION_HORIZONTAL', 'EFFECTIVENESS_PLAN') NOT NULL,
    `content` TEXT NULL,
    `data` JSON NULL,
    `isRequired` BOOLEAN NOT NULL DEFAULT true,
    `filledById` VARCHAR(191) NULL,
    `filledAt` DATETIME(3) NULL,
    `lockedAt` DATETIME(3) NULL,
    `revisionNote` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `CparSection_cparId_idx`(`cparId`),
    UNIQUE INDEX `CparSection_cparId_key_key`(`cparId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Verification` (
    `id` VARCHAR(191) NOT NULL,
    `cparId` VARCHAR(191) NOT NULL,
    `role` ENUM('QA', 'QA_HEAD', 'USER_DEPT', 'USER_HEAD', 'FACTORY_MGR', 'PRESDIR', 'ADMIN') NOT NULL,
    `verifierId` VARCHAR(191) NOT NULL,
    `decision` ENUM('VERIFIED', 'REVISE') NOT NULL,
    `comment` TEXT NULL,
    `targetSections` JSON NOT NULL,
    `cycle` INTEGER NOT NULL,
    `decidedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `Verification_cparId_cycle_idx`(`cparId`, `cycle`),
    INDEX `Verification_verifierId_idx`(`verifierId`),
    UNIQUE INDEX `Verification_cparId_role_cycle_key`(`cparId`, `role`, `cycle`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MonitoringPeriod` (
    `id` VARCHAR(191) NOT NULL,
    `cparId` VARCHAR(191) NOT NULL,
    `claimId` VARCHAR(191) NOT NULL,
    `cycle` INTEGER NOT NULL DEFAULT 1,
    `periodNo` INTEGER NOT NULL,
    `openedAt` DATETIME(3) NULL,
    `dueDate` DATETIME(3) NOT NULL,
    `status` ENUM('PENDING', 'EFFECTIVE', 'NOT_EFFECTIVE') NOT NULL DEFAULT 'PENDING',
    `note` TEXT NULL,
    `filledById` VARCHAR(191) NULL,
    `filledAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `MonitoringPeriod_claimId_status_idx`(`claimId`, `status`),
    INDEX `MonitoringPeriod_cparId_status_idx`(`cparId`, `status`),
    INDEX `MonitoringPeriod_dueDate_idx`(`dueDate`),
    UNIQUE INDEX `MonitoringPeriod_cparId_cycle_periodNo_key`(`cparId`, `cycle`, `periodNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MonitoringCheckItem` (
    `id` VARCHAR(191) NOT NULL,
    `cparId` VARCHAR(191) NOT NULL,
    `claimId` VARCHAR(191) NOT NULL,
    `cycle` INTEGER NOT NULL DEFAULT 1,
    `order` INTEGER NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `MonitoringCheckItem_cparId_cycle_idx`(`cparId`, `cycle`),
    INDEX `MonitoringCheckItem_claimId_cycle_idx`(`claimId`, `cycle`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MonitoringCheck` (
    `id` VARCHAR(191) NOT NULL,
    `periodId` VARCHAR(191) NOT NULL,
    `itemId` VARCHAR(191) NOT NULL,
    `judgement` ENUM('PENDING', 'OK', 'NG', 'OK_NEED_IMPROVEMENT') NOT NULL DEFAULT 'PENDING',
    `note` TEXT NULL,
    `judgedById` VARCHAR(191) NULL,
    `judgedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MonitoringCheck_itemId_idx`(`itemId`),
    UNIQUE INDEX `MonitoringCheck_periodId_itemId_key`(`periodId`, `itemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MonitoringResult` (
    `id` VARCHAR(191) NOT NULL,
    `periodId` VARCHAR(191) NOT NULL,
    `claimId` VARCHAR(191) NOT NULL,
    `kind` ENUM('PRODUCTION', 'INSPECTION') NOT NULL,
    `recordedOn` DATETIME(3) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `okCount` INTEGER NOT NULL,
    `ngCount` INTEGER NOT NULL,
    `note` TEXT NULL,
    `recordedById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `MonitoringResult_periodId_kind_recordedOn_idx`(`periodId`, `kind`, `recordedOn`),
    INDEX `MonitoringResult_claimId_recordedOn_idx`(`claimId`, `recordedOn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ImprovementReport` (
    `id` VARCHAR(191) NOT NULL,
    `cparId` VARCHAR(191) NOT NULL,
    `claimId` VARCHAR(191) NOT NULL,
    `cycle` INTEGER NOT NULL DEFAULT 1,
    `summary` TEXT NOT NULL,
    `lessonLearned` TEXT NULL,
    `a3Content` JSON NULL,
    `submittedById` VARCHAR(191) NOT NULL,
    `submittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `ImprovementReport_cparId_cycle_idx`(`cparId`, `cycle`),
    INDEX `ImprovementReport_claimId_idx`(`claimId`),
    INDEX `ImprovementReport_submittedById_idx`(`submittedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Attachment` (
    `id` VARCHAR(191) NOT NULL,
    `entityType` VARCHAR(191) NOT NULL,
    `entityId` VARCHAR(191) NOT NULL,
    `originalName` VARCHAR(255) NOT NULL,
    `mimeType` VARCHAR(191) NOT NULL,
    `size` INTEGER NOT NULL,
    `path` VARCHAR(500) NOT NULL,
    `caption` VARCHAR(300) NULL,
    `claimId` VARCHAR(191) NULL,
    `uploadedById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `Attachment_entityType_entityId_idx`(`entityType`, `entityId`),
    INDEX `Attachment_claimId_idx`(`claimId`),
    INDEX `Attachment_uploadedById_idx`(`uploadedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `GeneratedDocument` (
    `id` VARCHAR(191) NOT NULL,
    `claimId` VARCHAR(191) NOT NULL,
    `cparId` VARCHAR(191) NULL,
    `cparKey` VARCHAR(30) NOT NULL,
    `kind` ENUM('BAD_NEWS', 'QUICK_INFO', 'CPAR', 'MONITORING', 'A3') NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `cycle` INTEGER NOT NULL DEFAULT 1,
    `path` VARCHAR(500) NOT NULL,
    `snapshot` JSON NOT NULL,
    `isDraft` BOOLEAN NOT NULL DEFAULT false,
    `generatedById` VARCHAR(191) NULL,
    `generatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `GeneratedDocument_claimId_idx`(`claimId`),
    INDEX `GeneratedDocument_cparId_idx`(`cparId`),
    UNIQUE INDEX `GeneratedDocument_claimId_cparKey_kind_cycle_version_key`(`claimId`, `cparKey`, `kind`, `cycle`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Notification` (
    `id` VARCHAR(191) NOT NULL,
    `claimId` VARCHAR(191) NULL,
    `type` ENUM('CLAIM_REVIEW_REQUEST', 'CLAIM_REVISION_REQUEST', 'NEW_CUSTOMER_CLAIM', 'CPAR_REQUEST', 'CPAR_CANCELLED', 'CLAIM_IGNORATION', 'CPAR_DAILY_REMINDER', 'CPAR_REVIEW_REQUEST', 'CPAR_REVIEW_REMINDER', 'CPAR_REVISION_REQUEST', 'CPAR_APPROVED', 'CPAR_EVIDENCE_REQUEST', 'MONITORING_EVIDENCE_REQUEST', 'MONITORING_WEEKLY_REMINDER', 'CAPA_NOT_EFFECTIVE', 'MONITORING_FINISHED') NOT NULL,
    `recipients` JSON NOT NULL,
    `ccRecipients` JSON NOT NULL,
    `subject` VARCHAR(300) NOT NULL,
    `dedupeKey` VARCHAR(255) NOT NULL,
    `status` ENUM('QUEUED', 'SENT', 'FAILED') NOT NULL DEFAULT 'QUEUED',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `sentAt` DATETIME(3) NULL,
    `errorMessage` TEXT NULL,
    `payload` JSON NULL,
    `attachmentPaths` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Notification_dedupeKey_key`(`dedupeKey`),
    INDEX `Notification_claimId_idx`(`claimId`),
    INDEX `Notification_status_idx`(`status`),
    INDEX `Notification_type_createdAt_idx`(`type`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` VARCHAR(191) NOT NULL,
    `actorId` VARCHAR(191) NULL,
    `entityType` VARCHAR(191) NOT NULL,
    `entityId` VARCHAR(191) NOT NULL,
    `claimId` VARCHAR(191) NULL,
    `action` VARCHAR(191) NOT NULL,
    `fromStatus` ENUM('DRAFT', 'PENDING_QA_HEAD_REVIEW', 'REVISION_REQUESTED', 'PUBLISHED', 'IGNORED', 'CPAR_ISSUED', 'CPAR_IN_PROGRESS', 'CPAR_UNDER_VERIFICATION', 'CPAR_REVISION', 'CPAR_APPROVED', 'CAPA_MONITORING', 'VERIFIED_CLOSED') NULL,
    `toStatus` ENUM('DRAFT', 'PENDING_QA_HEAD_REVIEW', 'REVISION_REQUESTED', 'PUBLISHED', 'IGNORED', 'CPAR_ISSUED', 'CPAR_IN_PROGRESS', 'CPAR_UNDER_VERIFICATION', 'CPAR_REVISION', 'CPAR_APPROVED', 'CAPA_MONITORING', 'VERIFIED_CLOSED') NULL,
    `payloadDiff` JSON NULL,
    `ipAddress` VARCHAR(191) NULL,
    `userAgent` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_claimId_createdAt_idx`(`claimId`, `createdAt`),
    INDEX `AuditLog_entityType_entityId_idx`(`entityType`, `entityId`),
    INDEX `AuditLog_actorId_idx`(`actorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Counter` (
    `id` VARCHAR(191) NOT NULL,
    `scope` ENUM('CLAIM', 'CPAR') NOT NULL,
    `bucket` VARCHAR(191) NOT NULL,
    `value` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Counter_scope_bucket_key`(`scope`, `bucket`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserRole` ADD CONSTRAINT `UserRole_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserRole` ADD CONSTRAINT `UserRole_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `Role`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Claim` ADD CONSTRAINT `Claim_productCategoryId_fkey` FOREIGN KEY (`productCategoryId`) REFERENCES `ProductCategory`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Claim` ADD CONSTRAINT `Claim_ncDetailId_fkey` FOREIGN KEY (`ncDetailId`) REFERENCES `NonConformanceDetail`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Claim` ADD CONSTRAINT `Claim_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Claim` ADD CONSTRAINT `Claim_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Claim` ADD CONSTRAINT `Claim_ignoredById_fkey` FOREIGN KEY (`ignoredById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Claim` ADD CONSTRAINT `Claim_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClaimPart` ADD CONSTRAINT `ClaimPart_claimId_fkey` FOREIGN KEY (`claimId`) REFERENCES `Claim`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Cpar` ADD CONSTRAINT `Cpar_claimId_fkey` FOREIGN KEY (`claimId`) REFERENCES `Claim`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Cpar` ADD CONSTRAINT `Cpar_responsibleDeptId_fkey` FOREIGN KEY (`responsibleDeptId`) REFERENCES `Department`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Cpar` ADD CONSTRAINT `Cpar_userHeadVerifierId_fkey` FOREIGN KEY (`userHeadVerifierId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Cpar` ADD CONSTRAINT `Cpar_cancelledById_fkey` FOREIGN KEY (`cancelledById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CparCftMember` ADD CONSTRAINT `CparCftMember_cparId_fkey` FOREIGN KEY (`cparId`) REFERENCES `Cpar`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CparCftMember` ADD CONSTRAINT `CparCftMember_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CparInitialDocument` ADD CONSTRAINT `CparInitialDocument_picId_fkey` FOREIGN KEY (`picId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CparInitialDocument` ADD CONSTRAINT `CparInitialDocument_cparId_fkey` FOREIGN KEY (`cparId`) REFERENCES `Cpar`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CparInitialDocument` ADD CONSTRAINT `CparInitialDocument_initialDocumentId_fkey` FOREIGN KEY (`initialDocumentId`) REFERENCES `InitialDocument`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CparSection` ADD CONSTRAINT `CparSection_cparId_fkey` FOREIGN KEY (`cparId`) REFERENCES `Cpar`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CparSection` ADD CONSTRAINT `CparSection_filledById_fkey` FOREIGN KEY (`filledById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Verification` ADD CONSTRAINT `Verification_cparId_fkey` FOREIGN KEY (`cparId`) REFERENCES `Cpar`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Verification` ADD CONSTRAINT `Verification_verifierId_fkey` FOREIGN KEY (`verifierId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringPeriod` ADD CONSTRAINT `MonitoringPeriod_cparId_fkey` FOREIGN KEY (`cparId`) REFERENCES `Cpar`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringPeriod` ADD CONSTRAINT `MonitoringPeriod_claimId_fkey` FOREIGN KEY (`claimId`) REFERENCES `Claim`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringPeriod` ADD CONSTRAINT `MonitoringPeriod_filledById_fkey` FOREIGN KEY (`filledById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringCheckItem` ADD CONSTRAINT `MonitoringCheckItem_cparId_fkey` FOREIGN KEY (`cparId`) REFERENCES `Cpar`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringCheckItem` ADD CONSTRAINT `MonitoringCheckItem_claimId_fkey` FOREIGN KEY (`claimId`) REFERENCES `Claim`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringCheck` ADD CONSTRAINT `MonitoringCheck_periodId_fkey` FOREIGN KEY (`periodId`) REFERENCES `MonitoringPeriod`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringCheck` ADD CONSTRAINT `MonitoringCheck_itemId_fkey` FOREIGN KEY (`itemId`) REFERENCES `MonitoringCheckItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringCheck` ADD CONSTRAINT `MonitoringCheck_judgedById_fkey` FOREIGN KEY (`judgedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringResult` ADD CONSTRAINT `MonitoringResult_periodId_fkey` FOREIGN KEY (`periodId`) REFERENCES `MonitoringPeriod`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringResult` ADD CONSTRAINT `MonitoringResult_claimId_fkey` FOREIGN KEY (`claimId`) REFERENCES `Claim`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MonitoringResult` ADD CONSTRAINT `MonitoringResult_recordedById_fkey` FOREIGN KEY (`recordedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ImprovementReport` ADD CONSTRAINT `ImprovementReport_cparId_fkey` FOREIGN KEY (`cparId`) REFERENCES `Cpar`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ImprovementReport` ADD CONSTRAINT `ImprovementReport_claimId_fkey` FOREIGN KEY (`claimId`) REFERENCES `Claim`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ImprovementReport` ADD CONSTRAINT `ImprovementReport_submittedById_fkey` FOREIGN KEY (`submittedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attachment` ADD CONSTRAINT `Attachment_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `GeneratedDocument` ADD CONSTRAINT `GeneratedDocument_claimId_fkey` FOREIGN KEY (`claimId`) REFERENCES `Claim`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `GeneratedDocument` ADD CONSTRAINT `GeneratedDocument_cparId_fkey` FOREIGN KEY (`cparId`) REFERENCES `Cpar`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_claimId_fkey` FOREIGN KEY (`claimId`) REFERENCES `Claim`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

