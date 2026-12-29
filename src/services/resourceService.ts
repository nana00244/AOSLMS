import type { Resource, Role } from '../data';

export interface ResourceFilters {
  resources: Resource[];
  role: Role | null;
  userId: string;
  activeTab: 'all' | 'my_uploads';
  selectedClassFilter: string;
  selectedCategory: string;
  selectedFileType: string;
  selectedSubject: string;
  searchQuery: string;
  assignedClasses: string[];
  activeTerm?: number;
}

export function canManageResource(_resource: Resource, userId: string, role: Role | null) {
  return Boolean(userId) && (role === 'Administrator' || role === 'Teacher');
}

/** Keep student visibility scoped while allowing staff to find any school resource. */
export function filterResources({
  resources,
  role,
  userId,
  activeTab,
  selectedClassFilter,
  selectedCategory,
  selectedFileType,
  selectedSubject,
  searchQuery,
  assignedClasses,
  activeTerm,
}: ResourceFilters) {
  if (role !== 'Teacher' && role !== 'Administrator' && role !== 'Student') return [];
  const q = searchQuery.trim().toLowerCase();
  return resources.filter((resource) => {
    if (
      role === 'Student' &&
      activeTerm !== undefined &&
      resource.term !== undefined &&
      resource.term !== null &&
      resource.term !== ''
    ) {
      const resTerm = String(resource.term);
      if (resTerm !== String(activeTerm) && resTerm !== `Term ${activeTerm}`) {
        return false;
      }
    }
    const targets = resource.targetClassIds?.length ? resource.targetClassIds : [resource.classId];
    if (activeTab === 'my_uploads' && resource.uploadedBy !== userId) return false;
    if (
      role === 'Student' &&
      !assignedClasses.some((id) => targets.includes(id) || targets.includes('all'))
    )
      return false;
    if (
      selectedClassFilter !== 'all' &&
      !targets.includes(selectedClassFilter) &&
      !targets.includes('all')
    )
      return false;

    if (
      q &&
      ![
        resource.title,
        resource.description,
        resource.subject,
        resource.category,
        resource.filename,
        resource.content,
      ].some((value) => value?.toLowerCase().includes(q))
    ) {
      return false;
    }
    if (selectedCategory !== 'all' && resource.category !== selectedCategory) return false;
    if (
      selectedFileType !== 'all' &&
      (resource.fileType || resource.type).toLowerCase() !== selectedFileType.toLowerCase()
    ) {
      return false;
    }
    if (
      selectedSubject !== 'all' &&
      resource.subjectId !== selectedSubject &&
      resource.subject !== selectedSubject
    ) {
      return false;
    }
    return true;
  });
}
