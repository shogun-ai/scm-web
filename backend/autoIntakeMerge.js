// Pure merge helpers for AI document extraction results (ID card / address reference / org / vehicle / property).
// Kept apart from server.js so they can be unit tested.

export function firstTruthy(...values) {
    return values.find(v => v !== undefined && v !== null && String(v).trim() !== '') || '';
}

// ID card and registered-address reference are kept as separate evidence under applicationData.kyc and never overwrite what the
// applicant typed (borrower.address is only a fallback when the applicant gave none, flagged so the questionnaire can tell them apart).
export function mergeKycResult(appData = {}, incoming = {}, now = new Date()) {
    const next = JSON.parse(JSON.stringify(appData || {}));
    const at = now;
    next.kyc = { ...(next.kyc || {}) };
    // Blank fields never replace good values; a result with nothing useful is ignored.
    const fold = (current, incoming) => {
        if (!incoming || typeof incoming !== 'object') return current;
        const clean = Object.fromEntries(Object.entries(incoming).filter(([, value]) => firstTruthy(value) !== ''));
        if (!Object.keys(clean).length) return current;
        return { ...(current || {}), ...clean, extractedAt: at };
    };
    const idCard = fold(next.kyc.idCard, incoming.idCard);
    const addressReference = fold(next.kyc.addressReference, incoming.addressReference);
    if (idCard) next.kyc.idCard = idCard;
    if (addressReference) next.kyc.addressReference = addressReference;
    return next;
}

export function mergeAutoIntakeResult(appData = {}, result = {}) {
    const next = JSON.parse(JSON.stringify(appData || {}));
    if (result.borrower) {
        next.borrower = {
            ...(next.borrower || {}),
            clanName: firstTruthy(next.borrower?.clanName, result.borrower.clanName),
            lastName: firstTruthy(next.borrower?.lastName, result.borrower.lastName),
            firstName: firstTruthy(next.borrower?.firstName, result.borrower.firstName),
            fatherName: firstTruthy(next.borrower?.fatherName, result.borrower.fatherName),
            regNo: firstTruthy(next.borrower?.regNo, result.borrower.regNo),
            dob: firstTruthy(next.borrower?.dob, result.borrower.dob),
            gender: firstTruthy(next.borrower?.gender, result.borrower.gender),
            citizenship: firstTruthy(next.borrower?.citizenship, result.borrower.citizenship),
            idIssueDate: firstTruthy(next.borrower?.idIssueDate, result.borrower.issueDate),
            idExpiryDate: firstTruthy(next.borrower?.idExpiryDate, result.borrower.expiryDate),
        };
        if (!firstTruthy(next.borrower.address) && firstTruthy(result.borrower.address)) { next.borrower.address = result.borrower.address; next.borrower.addressFromAi = true; }
    }
    if (result.org) {
        next.org = {
            ...(next.org || {}),
            orgName: firstTruthy(next.org?.orgName, result.org.orgName),
            orgRegNo: firstTruthy(next.org?.orgRegNo, result.org.orgRegNo),
            foundedDate: firstTruthy(next.org?.foundedDate, result.org.foundedDate),
            legalForm: firstTruthy(next.org?.legalForm, result.org.legalForm),
            industry: firstTruthy(next.org?.industry, result.org.industry),
            orgAddress: firstTruthy(next.org?.orgAddress, next.org?.address, result.org.address),
            address: firstTruthy(next.org?.address, next.org?.orgAddress, result.org.address),
        };
    }
    if (result.vehicle) {
        const collaterals = Array.isArray(next.collaterals) ? [...next.collaterals] : [];
        const idx = collaterals.findIndex(c => c.type === 'vehicle');
        const current = idx >= 0 ? collaterals[idx] : { type: 'vehicle' };
        const vehicle = {
            ...(current.vehicle || {}),
            plateNumber: firstTruthy(current.vehicle?.plateNumber, result.vehicle.plateNumber),
            make: firstTruthy(current.vehicle?.make, result.vehicle.make),
            model: firstTruthy(current.vehicle?.model, result.vehicle.model),
            year: firstTruthy(current.vehicle?.year, result.vehicle.year),
            color: firstTruthy(current.vehicle?.color, result.vehicle.color),
            engineNumber: firstTruthy(current.vehicle?.engineNumber, result.vehicle.engineNumber),
            chassisNumber: firstTruthy(current.vehicle?.chassisNumber, result.vehicle.chassisNumber),
            ownerName: firstTruthy(current.vehicle?.ownerName, result.vehicle.ownerName),
            ownerRegNo: firstTruthy(current.vehicle?.ownerRegNo, result.vehicle.ownerRegNo),
        };
        const merged = { ...current, type: 'vehicle', vehicle };
        if (idx >= 0) collaterals[idx] = merged; else collaterals.push(merged);
        next.collaterals = collaterals;
    }
    if (result.property) {
        const collaterals = Array.isArray(next.collaterals) ? [...next.collaterals] : [];
        const idx = collaterals.findIndex(c => c.type === 'real_estate');
        const current = idx >= 0 ? collaterals[idx] : { type: 'real_estate' };
        const property = {
            ...(current.property || {}),
            certificateNumber: firstTruthy(current.property?.certificateNumber, result.property.certificateNumber),
            propertyType: firstTruthy(current.property?.propertyType, result.property.propertyType),
            address: firstTruthy(current.property?.address, result.property.address),
            area: firstTruthy(current.property?.area, result.property.area),
            ownerName: firstTruthy(current.property?.ownerName, result.property.ownerName),
            ownerRegNo: firstTruthy(current.property?.ownerRegNo, result.property.ownerRegNo),
            registrationDate: firstTruthy(current.property?.registrationDate, result.property.registrationDate),
        };
        const merged = { ...current, type: 'real_estate', property };
        if (idx >= 0) collaterals[idx] = merged; else collaterals.push(merged);
        next.collaterals = collaterals;
    }
    return next;
}

// Files whose fieldName is one of `fields` (or ends with `_<field>`) and that have a downloadable URL.
export const filesByFields = (fileDetails = [], fields = []) => {
    const fieldSet = new Set(fields);
    return (Array.isArray(fileDetails) ? fileDetails : []).filter(file => {
        const fieldName = String(file?.fieldName || '');
        return file?.fileUrl && (fieldSet.has(fieldName) || fields.some(field => fieldName.endsWith(`_${field}`)));
    });
};

// fileDetails + taskFiles can describe the same upload: keep one per publicId (else per URL).
export function dedupeFiles(files = []) {
    const seen = new Set();
    return files.filter(file => {
        const key = file?.publicId || file?.fileUrl || '';
        if (!key) return true;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}
