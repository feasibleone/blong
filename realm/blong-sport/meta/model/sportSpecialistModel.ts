import {model} from '@feasibleone/blong';

/** `sportSpecialistModel` — person fields + the qualification group. @@D-595 */
export default model(
    () =>
        async function sportSpecialistModel() {
            return {
                subject: 'sport',
                object: 'specialist',
                objectTitle: 'Sports Specialist',
                public: true,
                // Deletion: a delete asks first, naming the records that go with it.
                deletion: {mode: 'prompt'},
                menu: {group: 'Registry', order: 5},
                nameField: 'specialist.personName',
                schema: {
                    properties: {
                        specialist: {
                            properties: {
                                // Derived from the parts by the profile handler, so it is shown, not
                                // asked for (`@@D-595`).
                                personName: {
                                    title: 'Full Name',
                                    filter: true,
                                    widget: {hideLabel: true, align: 'center'},
                                },
                                firstName: {title: 'First Name', required: true},
                                middleName: {title: 'Middle Name'},
                                lastName: {title: 'Last Name', required: true, filter: true},
                                internationalName: {title: 'International Spelling'},
                                birthDate: {title: 'Date of Birth', widget: {type: 'date'}},
                                gender: {
                                    title: 'Gender',
                                    widget: {
                                        options: [
                                            {value: 'female', label: 'Female'},
                                            {value: 'male', label: 'Male'},
                                        ],
                                    },
                                },
                                nationality: {title: 'Nationality'},
                                citizenship: {title: 'Citizenship'},
                                photoUrl: {
                                    title: 'Photograph',
                                    widget: {
                                        type: 'blobImage',
                                        namespace: 'party',
                                        accept: 'image/*',
                                        size: 140,
                                        hideLabel: true,
                                        align: 'center',
                                    },
                                },
                                specialistStatus: {
                                    title: 'Status',
                                    required: true,
                                    widget: {
                                        options: [
                                            {value: 'active', label: 'Active'},
                                            {value: 'inactive', label: 'Inactive'},
                                        ],
                                    },
                                },
                                expertAreaId: {
                                    title: 'Expert Area',
                                    required: true,
                                    widget: {dropdown: 'sport.area'},
                                },
                                specialtyName: {title: 'Specialty'},
                                qualificationLevel: {title: 'Qualification Level'},
                                certificationNumber: {title: 'Certification No'},
                                certificationStatus: {
                                    title: 'Certification Status',
                                    widget: {
                                        options: [
                                            {value: 'active', label: 'Active'},
                                            {value: 'inactive', label: 'Inactive'},
                                            {value: 'terminated', label: 'Terminated'},
                                        ],
                                    },
                                },
                                certificationValidUntil: {
                                    title: 'Certification Valid Until',
                                    widget: {type: 'date'},
                                },
                                careerStartDate: {title: 'Career Start', widget: {type: 'date'}},
                                specialistNote: {title: 'Notes', widget: {type: 'textArea'}},
                            },
                            widget: {
                                columns: ['personName', 'expertAreaId', 'certificationStatus'],
                            },
                        },
                    },
                },
                cards: {
                    browse: {label: 'Specialists', widgets: ['specialist']},
                    person: {
                        label: '',
                        className: 'col-12 md:col-4 xl:col-3',
                        widgets: [
                            'specialist.photoUrl',
                            {
                                name: 'athlete.personName',
                                id: 'personName',
                                widget: {type: 'display'},
                            },
                        ],
                    },
                    identity: {
                        label: 'Basic Identification',
                        className: 'col-12 md:col-8 xl:col-9',
                        widgets: [
                            'specialist.firstName',
                            'specialist.middleName',
                            'specialist.lastName',
                            'specialist.internationalName',
                            'specialist.birthDate',
                            'specialist.gender',
                            'specialist.nationality',
                            'specialist.citizenship',
                            'specialist.specialistStatus',
                        ],
                    },
                    qualification: {
                        label: 'Qualification and Expertise',
                        widgets: [
                            'specialist.expertAreaId',
                            'specialist.specialtyName',
                            'specialist.qualificationLevel',
                            'specialist.careerStartDate',
                            'specialist.certificationNumber',
                            'specialist.certificationStatus',
                            'specialist.certificationValidUntil',
                            'specialist.specialistNote',
                        ],
                    },
                    detail: {
                        label: '',
                        readOnly: true,
                        watch: '$.selected.specialist',
                        widgets: [
                            '$.edit.specialist.photoUrl',
                            '$.edit.specialist.personName',
                            '$.edit.specialist.specialistStatus',
                            '$.edit.specialist.birthDate',
                            '$.edit.specialist.gender',
                            '$.edit.specialist.nationality',
                            '$.edit.specialist.specialtyName',
                            '$.edit.specialist.qualificationLevel',
                        ],
                    },
                },
                layouts: {
                    // `edit` is the tabbed layout, so create and open show the same
                    // page — the rule the athlete page set. @@D-611
                    edit: {
                        orientation: 'left',
                        items: [
                            {
                                id: 'identity',
                                label: 'Identification',
                                icon: 'pi pi-id-card',
                                widgets: ['person', 'identity'],
                            },
                            {
                                id: 'qualification',
                                label: 'Qualification',
                                icon: 'pi pi-verified',
                                widgets: ['qualification'],
                            },
                        ],
                    },
                    editSplit: [['person', 'identity'], 'qualification'],
                },
                browser: {
                    title: 'Sports Specialists',
                    icon: 'pi pi-heart',
                    permission: {
                        browse: 'sport.specialist.find',
                        add: 'sport.specialist.add',
                        edit: 'sport.specialist.edit',
                        delete: 'sport.specialist.remove',
                    },
                    toolbar: [
                        {
                            label: 'Create',
                            icon: 'pi pi-plus',
                            action: 'component/sport.specialist.new',
                            permission: 'sport.specialist.add',
                        },
                        {
                            label: 'Edit',
                            icon: 'pi pi-pencil',
                            enabled: 'current',
                            method: 'component/sport.specialist.open',
                            params: '${current}',
                        },
                        {
                            label: 'Delete',
                            icon: 'pi pi-trash',
                            enabled: 'selected',
                            confirm: 'Delete the selected specialist?',
                            method: 'sport.specialist.remove',
                            params: {specialistId: '${specialistId}'},
                            refresh: true,
                        },
                    ],
                },
            };
        },
);
