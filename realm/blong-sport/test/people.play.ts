/**
 * People pages — athlete, coach and specialist CRUD.
 *
 * `cleanupModel` deletes rows a previous run left behind (`ENT-PLAY-*`) so a
 * re-run does not accumulate; `browseModel` filters to the seeded marker so
 * test-created rows never leak into the baseline capture.
 *
 * The athlete is the layout reference: its form is a flat profile payload split
 * across `party_person` and `sport_athlete`, with a dropdown into the classifier
 * tables (`sport.sport`, `sport.discipline`). @@D-595 @@D-596
 */
import {expect, test} from '@feasibleone/blong-browser/playwright/shared';
import {browseModel, cleanupModel, createAndEditModel} from '../source/sportPlay.js';

test.use({blongPermissions: true});

test.describe('People', () => {
    cleanupModel(test, expect, {
        subject: 'sport',
        object: 'athlete',
        // Only this spec's rows: the other specs mint `ENT-PLAY-<prefix>` names,
        // and a bare `ENT-PLAY` here would delete their athletes — whose
        // participations the foreign key then refuses to orphan.
        search: 'ENT-PLAY-00',
        removeMethod: 'sport.athlete.remove',
    });

    /**
     * The coach and the specialist this spec creates, removed by their own
     * prefixes. Without these the file added one of each per run and never took
     * them away: the counts grew with every local suite, and a later cleanup's
     * confirmation picture then showed twelve rows where the baseline has one.
     */
    cleanupModel(test, expect, {
        subject: 'sport',
        object: 'coach',
        search: 'ENT-PLAY-002',
        removeMethod: 'sport.coach.remove',
    });

    cleanupModel(test, expect, {
        subject: 'sport',
        object: 'specialist',
        search: 'ENT-PLAY-003',
        removeMethod: 'sport.specialist.remove',
    });

    browseModel(test, expect, {
        subject: 'sport',
        object: 'athlete',
        // A seeded record, selected, so the page's details panel is part of the picture — that panel
        // is where the photograph and the register's own fields are read.
        searchText: 'Стефка',
        selectRow: true,
    });

    createAndEditModel(test, expect, {
        subject: 'sport',
        object: 'athlete',
        fields: {
            'athlete.firstName': 'ENT-PLAY-001',
            'athlete.lastName': 'Athlete',
            'athlete.athleteStatus': {widget: 'select', value: 'Active'},
            'athlete.primarySportId': {widget: 'dropdown', value: 'Athletics'},
        },
        // The full name is derived from the parts and shown read-only, so the edit changes a part.
        editFields: {
            'athlete.nationality': 'BUL',
        },
        search: 'ENT-PLAY-001',
    });

    createAndEditModel(test, expect, {
        subject: 'sport',
        object: 'coach',
        fields: {
            'coach.firstName': 'ENT-PLAY-002',
            'coach.lastName': 'Coach',
            'coach.coachStatus': {widget: 'select', value: 'Active'},
        },
        editFields: {
            'coach.nationality': 'BUL',
        },
        search: 'ENT-PLAY-002',
    });

    createAndEditModel(test, expect, {
        subject: 'sport',
        object: 'specialist',
        fields: {
            'specialist.firstName': 'ENT-PLAY-003',
            'specialist.lastName': 'Specialist',
            'specialist.specialistStatus': {widget: 'select', value: 'Active'},
            'specialist.expertAreaId': {widget: 'dropdown', value: 'Sports Medicine'},
        },
        editFields: {
            'specialist.nationality': 'BUL',
        },
        search: 'ENT-PLAY-003',
    });
});
