/* IMPORTANT
 * This snapshot file is auto-generated, but designed for humans.
 * It should be checked into source control and tracked carefully.
 * Re-generate by setting TAP_SNAPSHOT=1 and running tests.
 * Make sure to inspect the output below.  Do not ignore changes!
 */
'use strict'
exports[`index.test.ts > TAP > kustomize flow (server) > plan find > planIsDeterministic > plan 1`] = `
Object {
  "apiDocs": Array [
    Object {
      "docDeployment": "kustomize",
      "docId": "blong",
      "docName": "blong",
      "docRealm": "blong",
      "docUrl": "/documentation/blong",
      "docVersion": "<realm version>",
    },
    Object {
      "docDeployment": "kustomize",
      "docId": "identity",
      "docName": "identity",
      "docRealm": "kustomize",
      "docUrl": "/documentation/identity",
      "docVersion": "<realm version>",
    },
    Object {
      "docDeployment": "kustomize",
      "docId": "kustomize",
      "docName": "kustomize",
      "docRealm": "kustomize",
      "docUrl": "/documentation/kustomize",
      "docVersion": "<realm version>",
    },
    Object {
      "docDeployment": "kustomize",
      "docId": "login",
      "docName": "login",
      "docRealm": "kustomize",
      "docUrl": "/documentation/login",
      "docVersion": "<realm version>",
    },
    Object {
      "docDeployment": "kustomize",
      "docId": "session",
      "docName": "session",
      "docRealm": "kustomize",
      "docUrl": "/documentation/session",
      "docVersion": "<realm version>",
    },
  ],
  "assets": Array [],
  "backingServiceRequest": Object {},
  "backingServices": Array [],
  "crd": undefined,
  "deployments": Array [
    Object {
      "layers": Array [
        "kustomize.orchestrator",
        "kustomize.gateway",
        "srv.orchestrator",
        "browser.serverConfig",
        "browser.gateway",
        "blong.adapter",
        "blong.orchestrator",
        "blong.gateway",
      ],
      "name": "kustomize",
      "namespaces": Array [
        "kustomize",
        "identity",
        "login",
        "session",
        "blong",
      ],
      "realms": Array [
        "kustomize",
        "srv",
        "browser",
        "blong",
      ],
      "replicas": 1,
      "resources": Object {
        "limits": Object {
          "cpu": "1",
          "memory": "512Mi",
        },
        "requests": Object {
          "cpu": "50m",
          "memory": "128Mi",
        },
      },
    },
  ],
  "externalServices": Array [],
  "ingresses": Array [],
  "install": false,
  "manifests": Array [],
  "nodes": Array [
    "node-a",
    "node-b",
  ],
  "operator": Object {
    "image": undefined,
    "ingress": undefined,
    "intervalSeconds": 60,
    "replicas": 1,
  },
  "portal": Object {},
  "profile": "realm",
  "realmPkg": Object {
    "adapter": Object {
      "name": "adapter",
      "version": "<realm version>",
    },
    "blong": Object {
      "name": "@feasibleone/blong-realm",
      "version": "<realm version>",
    },
    "blong-kustomize": Object {
      "name": "@feasibleone/blong-kustomize",
      "version": "<realm version>",
    },
    "browser": Object {
      "name": "@feasibleone/blong-browser",
      "version": "<realm version>",
    },
    "codec": Object {
      "name": "codec",
      "version": "<realm version>",
    },
    "kustomize": Object {
      "name": "@feasibleone/blong-kustomize",
      "version": "<realm version>",
    },
    "orchestrator": Object {
      "name": "orchestrator",
      "version": "<realm version>",
    },
    "srv": Object {
      "name": "@feasibleone/blong-server",
      "version": "<realm version>",
    },
  },
  "secrets": Array [],
  "services": Array [
    Object {
      "deployment": "kustomize",
      "name": "kustomize",
      "namespace": "blong-suite",
      "ports": Array [],
    },
    Object {
      "deployment": "kustomize",
      "name": "identity",
      "namespace": "blong-suite",
      "ports": Array [],
    },
    Object {
      "deployment": "kustomize",
      "name": "login",
      "namespace": "blong-suite",
      "ports": Array [],
    },
    Object {
      "deployment": "kustomize",
      "name": "session",
      "namespace": "blong-suite",
      "ports": Array [],
    },
  ],
  "suite": Object {
    "database": false,
    "entry": undefined,
    "frameworkImage": "ghcr.io/feasibleone/blong-gogo",
    "intents": undefined,
    "minFrameworkVersion": undefined,
    "name": "blong-suite",
    "namespace": "blong-suite",
    "version": "<suite version>",
  },
  "suiteVolume": Object {
    "artifact": undefined,
    "attemptRetention": 5,
    "backend": "nodeLocal",
    "retention": 3,
    "rwxManifest": undefined,
    "rwxProvider": undefined,
    "storageClassName": undefined,
  },
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > aChangedJobIsANewJob > jobNames 1`] = `
Object {
  "file": "deployer/migrate.yaml",
  "first": "shop-migrate-9.9.9-fd0dc33d",
  "otherEntry": "shop-migrate-9.9.9-3a17aeaa",
  "otherVersion": "shop-migrate-9.9.10-7a127b7a",
  "regenerated": "shop-migrate-9.9.9-fd0dc33d",
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > aCrSpecDrivesTheTree > crSpec 1`] = `
Object {
  "namedAfterTheSpec": Array [],
  "namespaces": Array [
    "namespaces/blong-suite.yaml",
  ],
  "processes": Array [
    "deployments/blong-suite.yaml",
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > aDeploymentBringsItsOwnServices > backingService 1`] = `
Object {
  "alias": Object {
    "apiVersion": "v1",
    "kind": "Service",
    "metadata": Object {
      "labels": Object {
        "app.kubernetes.io/managed-by": "blong-kustomize",
        "app.kubernetes.io/name": "shop",
        "app.kubernetes.io/part-of": "shop",
        "app.kubernetes.io/version": "9.9.9",
        "blong.feasible.one/spec-hash": "4c623faf75bb23a7",
      },
      "name": "mysql",
      "namespace": "shop-suite",
    },
    "spec": Object {
      "externalName": "mysql.shop-services.svc.cluster.local",
      "ports": Array [
        Object {
          "name": "mysql",
          "port": 3306,
        },
      ],
      "type": "ExternalName",
    },
  },
  "claim": Object {
    "apiVersion": "v1",
    "kind": "PersistentVolumeClaim",
    "metadata": Object {
      "labels": Object {
        "app": "mysql",
        "app.kubernetes.io/managed-by": "blong-kustomize",
        "app.kubernetes.io/name": "shop",
        "app.kubernetes.io/part-of": "shop",
        "app.kubernetes.io/version": "9.9.9",
        "blong.feasible.one/spec-hash": "a99088295630014d",
      },
      "name": "mysql-data",
      "namespace": "shop-services",
    },
    "spec": Object {
      "accessModes": Array [
        "ReadWriteOnce",
      ],
      "resources": Object {
        "requests": Object {
          "storage": "10Gi",
        },
      },
      "storageClassName": "local-path",
    },
  },
  "credentials": Object {
    "apiVersion": "v1",
    "kind": "Secret",
    "metadata": Object {
      "labels": Object {
        "app": "mysql",
        "app.kubernetes.io/managed-by": "blong-kustomize",
        "app.kubernetes.io/name": "shop",
        "app.kubernetes.io/part-of": "shop",
        "app.kubernetes.io/version": "9.9.9",
        "blong.feasible.one/generated-credentials": "true",
        "blong.feasible.one/spec-hash": "cede31e07e6e7e45",
      },
      "name": "mysql-credentials",
      "namespace": "shop-services",
    },
    "stringData": Object {
      "MYSQL_PASSWORD": "bfb7c675e4c0982a449a68f1c",
      "MYSQL_USER": "b4bd05a5cb1393a8dfca1ec82",
    },
    "type": "Opaque",
  },
  "files": Array [
    "namespaces/shop-services.yaml",
    "services/mysql/claim.yaml",
    "services/mysql/credentials-in-suite.yaml",
    "services/mysql/credentials.yaml",
    "services/mysql/deployment.yaml",
    "services/mysql/init-config.yaml",
    "services/mysql/service.yaml",
  ],
  "init": Object {
    "apiVersion": "v1",
    "data": Object {
      "init.sql": String(
        CREATE DATABASE IF NOT EXISTS \`blong-suite\`;
        CREATE DATABASE IF NOT EXISTS \`blong-access\`;
        
      ),
    },
    "kind": "ConfigMap",
    "metadata": Object {
      "labels": Object {
        "app": "mysql",
        "app.kubernetes.io/managed-by": "blong-kustomize",
        "app.kubernetes.io/name": "shop",
        "app.kubernetes.io/part-of": "shop",
        "app.kubernetes.io/version": "9.9.9",
        "blong.feasible.one/spec-hash": "d44f45069d78cada",
      },
      "name": "mysql-init-config",
      "namespace": "shop-services",
    },
  },
  "workload": Object {
    "apiVersion": "apps/v1",
    "kind": "Deployment",
    "metadata": Object {
      "labels": Object {
        "app": "mysql",
        "app.kubernetes.io/managed-by": "blong-kustomize",
        "app.kubernetes.io/name": "shop",
        "app.kubernetes.io/part-of": "shop",
        "app.kubernetes.io/version": "9.9.9",
        "blong.feasible.one/spec-hash": "714490c5d90fc458",
      },
      "name": "mysql",
      "namespace": "shop-services",
    },
    "spec": Object {
      "replicas": 1,
      "selector": Object {
        "matchLabels": Object {
          "app": "mysql",
        },
      },
      "template": Object {
        "metadata": Object {
          "labels": Object {
            "app": "mysql",
          },
        },
        "spec": Object {
          "containers": Array [
            Object {
              "env": Array [
                Object {
                  "name": "MYSQL_USER",
                  "valueFrom": Object {
                    "secretKeyRef": Object {
                      "key": "MYSQL_USER",
                      "name": "mysql-credentials",
                    },
                  },
                },
                Object {
                  "name": "MYSQL_PASSWORD",
                  "valueFrom": Object {
                    "secretKeyRef": Object {
                      "key": "MYSQL_PASSWORD",
                      "name": "mysql-credentials",
                    },
                  },
                },
              ],
              "image": "mysql/mysql-server:8.0.32",
              "livenessProbe": Object {
                "exec": Object {
                  "command": Array [
                    "mysqladmin",
                    "ping",
                    "-h",
                    "127.0.0.1",
                  ],
                },
                "failureThreshold": 10,
                "initialDelaySeconds": 40,
                "periodSeconds": 30,
                "timeoutSeconds": 20,
              },
              "name": "mysql",
              "ports": Array [
                Object {
                  "containerPort": 3306,
                  "name": "mysql",
                },
              ],
              "readinessProbe": Object {
                "exec": Object {
                  "command": Array [
                    "mysqladmin",
                    "ping",
                    "-h",
                    "127.0.0.1",
                  ],
                },
                "initialDelaySeconds": 20,
                "periodSeconds": 10,
              },
              "resources": Object {
                "limits": Object {
                  "cpu": "1",
                  "memory": "768Mi",
                },
                "requests": Object {
                  "cpu": "50m",
                  "memory": "512Mi",
                },
              },
              "volumeMounts": Array [
                Object {
                  "mountPath": "/var/lib/mysql",
                  "name": "mysql-data",
                },
                Object {
                  "mountPath": "/docker-entrypoint-initdb.d",
                  "name": "mysql-init",
                },
              ],
            },
          ],
          "initContainers": Array [
            Object {
              "command": Array [
                "sh",
                "-c",
                "chown -R 27:27 /var/lib/mysql",
              ],
              "image": "busybox:1.36.1",
              "name": "volume-permissions",
              "volumeMounts": Array [
                Object {
                  "mountPath": "/var/lib/mysql",
                  "name": "mysql-data",
                },
              ],
            },
          ],
          "volumes": Array [
            Object {
              "name": "mysql-data",
              "persistentVolumeClaim": Object {
                "claimName": "mysql-data",
              },
            },
            Object {
              "configMap": Object {
                "name": "mysql-init-config",
              },
              "name": "mysql-init",
            },
          ],
        },
      },
    },
  },
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > aMonolithDispatchesInsideItsOnlyProcess > profileArgs 1`] = `
Object {
  "deployment": Array [
    "/opt/deploy/suite/index.ts",
    "release",
    "--remote.canSkipSocket=true",
    "--shop.orchestrator",
  ],
  "migration": Array [
    "/opt/deploy/suite/index.ts",
    "upgrade",
    "release",
    "--remote.canSkipSocket=true",
  ],
  "realmDeployment": Array [
    "/opt/deploy/suite/index.ts",
    "release",
    "--shop.orchestrator",
  ],
  "realmMigration": Array [
    "/opt/deploy/suite/index.ts",
    "upgrade",
    "release",
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > anAddressTravelsInTheOverlay > addressPlacement 1`] = `
Object {
  "declaredHost": "page.example.test",
  "exampleHost": "PLACEHOLDER",
  "hostInBase": false,
  "ingressInBase": Array [],
  "ingressInLocal": Array [
    "local/suite/ingresses/page-example-test.yaml",
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > anArtifactEntryIsFoundInAnyDirectory > artifactEntry 1`] = `
Object {
  "mounted": "/cache/demo/9/suite/blong-suite/index.ts",
  "none": "/cache/demo/9/index.ts",
  "relative": "/cache/demo/9/index.ts",
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > aSplitTreeKeepsTheArtifactOutOfTheBase > splitTree 1`] = `
Object {
  "deploymentPatch": Array [
    "- image: ghcr.io/feasibleone/blong-gogo:latest",
    "app.kubernetes.io/name: blong-suite",
    "app.kubernetes.io/name: blong-suite",
    "name: blong",
  ],
  "fillImageInTemplate": true,
  "fillModuleCarriesItsBytes": true,
  "fillModuleInBase": false,
  "fillModuleInOverlay": true,
  "frameworkImageInBase": false,
  "frameworkImageInOverlay": true,
  "identityInBase": false,
  "identityInBaseFiles": Array [],
  "identityInLocal": true,
  "imagesInBase": 2,
  "instanceDirs": Array [
    "local/suite/cache/blong-suite-fill-0.1.0-a1b2c3d4-node-a",
    "local/suite/cache/blong-suite-fill-0.1.0-a1b2c3d4-node-b",
  ],
  "namespacesInBase": 0,
  "nodesInBase": 0,
  "nodesInLocal": 2,
  "patches": 6,
  "placeholderInBase": true,
  "placeholdersInTemplate": true,
  "realVolumeInPatch": true,
  "rootNamesNamespace": false,
  "scriptInTemplate": false,
  "scriptMounted": true,
  "suiteChildNamespace": true,
  "templatesInBase": 2,
  "versionInBase": false,
  "versionInOverlay": true,
  "versionInTransformer": false,
  "versionsInBase": 9,
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > aVolumeIsNamedAfterItsArtifact > volumeIdentity 1`] = `
Object {
  "absent": "1.2.3",
  "fromDigest": "1.2.3-a1b2c3d4",
  "fromStamp": "1.2.3-88bdbb60",
  "unnamed": "1.2.3",
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > eachPortalNamesItsOwnService > portalServices 1`] = `
Object {
  "files": Array [
    "services/admin-http.yaml",
    "services/adminPanel-http.yaml",
    "services/store-http.yaml",
  ],
  "ingressPaths": Array [
    Object {
      "service": Object {
        "name": "admin-http",
        "port": Object {
          "number": 8080,
        },
      },
    },
    Object {
      "service": Object {
        "name": "admin-http",
        "port": Object {
          "number": 8080,
        },
      },
    },
    Object {
      "service": Object {
        "name": "adminPanel-http",
        "port": Object {
          "number": 8080,
        },
      },
    },
  ],
  "selector": Object {
    "app.kubernetes.io/instance": "admin",
    "app.kubernetes.io/part-of": "shop",
  },
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > everyNamespaceTheResolverAsksForHasAService > migrationStep 1`] = `
Object {
  "args": Array [
    "/opt/deploy/suite/index.ts",
    "upgrade",
    "release",
  ],
  "selectors": Array [],
  "waits": Array [],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > everyNamespaceTheResolverAsksForHasAService > namespaceServices 1`] = `
Object {
  "processLabels": Object {
    "app.kubernetes.io/instance": "core",
    "app.kubernetes.io/managed-by": "blong-kustomize",
    "app.kubernetes.io/name": "shop",
    "app.kubernetes.io/part-of": "shop",
    "app.kubernetes.io/version": "9.9.9",
    "blong.feasible.one/namespace-core": "true",
    "blong.feasible.one/namespace-subject": "true",
  },
  "service": Object {
    "ports": Array [
      Object {
        "name": "rpc",
        "port": 8091,
        "protocol": "TCP",
        "targetPort": "rpc",
      },
      Object {
        "name": "http",
        "port": 8080,
        "protocol": "TCP",
        "targetPort": "http",
      },
    ],
    "selector": Object {
      "app.kubernetes.io/part-of": "shop",
      "blong.feasible.one/namespace-subject": "true",
    },
    "type": "ClusterIP",
  },
  "services": Array [
    "services/access.yaml",
    "services/core.yaml",
    "services/subject.yaml",
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > everyReferenceInTheTreeResolves > danglingReferences 1`] = `
Object {
  "ingress": Array [
    "ingresses/shop.yaml: the path \\"/\\" points at Service \\"gone\\", which this tree does not define",
  ],
  "mount": Array [
    "deployments/shop.yaml: a container mounts volume \\"missing\\", which nothing declares",
  ],
  "resolved": Array [],
  "selector": Array [
    "services/other.yaml: nothing in this tree carries app.kubernetes.io/name=other",
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > objectsAreFingerprinted > generatedFileCount 1`] = `
17
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > objectsAreFingerprinted > generatedTree 1`] = `
Object {
  "cache/blong-suite-fill-1.0.0-node-a.yaml": String(
    apiVersion: batch/v1
    kind: Job
    metadata:
      labels:
        app.kubernetes.io/instance: blong-suite-fill-1.0.0-node-a
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/retention: "3"
        blong.feasible.one/spec-hash: b01fb66f425efc29
        blong.feasible.one/suite-version: 1.0.0
        blong.feasible.one/volume-identity: 1.0.0
      name: blong-suite-fill-1.0.0-node-a
      namespace: blong-suite
    spec:
      backoffLimit: 1
      template:
        metadata:
          labels:
            app.kubernetes.io/instance: blong-suite-fill-1.0.0-node-a
            app.kubernetes.io/managed-by: blong-kustomize
            app.kubernetes.io/name: blong-suite
            app.kubernetes.io/part-of: blong-suite
            app.kubernetes.io/version: 1.0.0
        spec:
          containers:
            - command:
                - node
                - /script/fill.mts
              env:
                - name: BLONG_ARTIFACT_ROOT
                  value: /var/lib/blong/suites/blong-suite
                - name: BLONG_ARTIFACT_IDENTITY
                  value: 1.0.0
                - name: BLONG_ARTIFACT_KEEP
                  value: "3"
                - name: BLONG_ARTIFACT_URL
                  value: ""
              image: ghcr.io/feasibleone/blong-gogo:latest
              name: fill
              resources:
                limits:
                  cpu: "1"
                  memory: 512Mi
                requests:
                  cpu: 50m
                  memory: 128Mi
              securityContext:
                runAsUser: 0
              volumeMounts:
                - mountPath: /var/lib/blong/suites/blong-suite
                  name: suite
                - mountPath: /script
                  name: fill-script
                  readOnly: true
          nodeSelector:
            kubernetes.io/hostname: node-a
          restartPolicy: Never
          serviceAccountName: blong
          volumes:
            - hostPath:
                path: /var/lib/blong/suites/blong-suite
                type: DirectoryOrCreate
              name: suite
            - configMap:
                name: fill-script
              name: fill-script
    
  ),
  "cache/blong-suite-fill-1.0.0-node-b.yaml": String(
    apiVersion: batch/v1
    kind: Job
    metadata:
      labels:
        app.kubernetes.io/instance: blong-suite-fill-1.0.0-node-b
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/retention: "3"
        blong.feasible.one/spec-hash: 53b695dce95b4142
        blong.feasible.one/suite-version: 1.0.0
        blong.feasible.one/volume-identity: 1.0.0
      name: blong-suite-fill-1.0.0-node-b
      namespace: blong-suite
    spec:
      backoffLimit: 1
      template:
        metadata:
          labels:
            app.kubernetes.io/instance: blong-suite-fill-1.0.0-node-b
            app.kubernetes.io/managed-by: blong-kustomize
            app.kubernetes.io/name: blong-suite
            app.kubernetes.io/part-of: blong-suite
            app.kubernetes.io/version: 1.0.0
        spec:
          containers:
            - command:
                - node
                - /script/fill.mts
              env:
                - name: BLONG_ARTIFACT_ROOT
                  value: /var/lib/blong/suites/blong-suite
                - name: BLONG_ARTIFACT_IDENTITY
                  value: 1.0.0
                - name: BLONG_ARTIFACT_KEEP
                  value: "3"
                - name: BLONG_ARTIFACT_URL
                  value: ""
              image: ghcr.io/feasibleone/blong-gogo:latest
              name: fill
              resources:
                limits:
                  cpu: "1"
                  memory: 512Mi
                requests:
                  cpu: 50m
                  memory: 128Mi
              securityContext:
                runAsUser: 0
              volumeMounts:
                - mountPath: /var/lib/blong/suites/blong-suite
                  name: suite
                - mountPath: /script
                  name: fill-script
                  readOnly: true
          nodeSelector:
            kubernetes.io/hostname: node-b
          restartPolicy: Never
          serviceAccountName: blong
          volumes:
            - hostPath:
                path: /var/lib/blong/suites/blong-suite
                type: DirectoryOrCreate
              name: suite
            - configMap:
                name: fill-script
              name: fill-script
    
  ),
  "cache/kustomization.yaml": String(
    apiVersion: kustomize.config.k8s.io/v1beta1
    kind: Kustomization
    resources:
      - blong-suite-fill-1.0.0-node-a.yaml
      - blong-suite-fill-1.0.0-node-b.yaml
    
  ),
  "configmaps/blong-api-docs.yaml": String(
    apiVersion: v1
    data:
      api-docs.json: |-
        {
          "docs": [
            {
              "docId": "blong",
              "docName": "blong",
              "docRealm": "blong",
              "docDeployment": "kustomize",
              "docVersion": "<realm version>",
              "docUrl": "/documentation/blong"
            },
            {
              "docId": "identity",
              "docName": "identity",
              "docRealm": "kustomize",
              "docDeployment": "kustomize",
              "docVersion": "<realm version>",
              "docUrl": "/documentation/identity"
            },
            {
              "docId": "kustomize",
              "docName": "kustomize",
              "docRealm": "kustomize",
              "docDeployment": "kustomize",
              "docVersion": "<realm version>",
              "docUrl": "/documentation/kustomize"
            },
            {
              "docId": "login",
              "docName": "login",
              "docRealm": "kustomize",
              "docDeployment": "kustomize",
              "docVersion": "<realm version>",
              "docUrl": "/documentation/login"
            },
            {
              "docId": "session",
              "docName": "session",
              "docRealm": "kustomize",
              "docDeployment": "kustomize",
              "docVersion": "<realm version>",
              "docUrl": "/documentation/session"
            }
          ]
        }
    kind: ConfigMap
    metadata:
      labels:
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/spec-hash: d3672b7ef60fb816
      name: blong-api-docs
      namespace: blong-suite
    
  ),
  "configmaps/fill-script.yaml": String(
    apiVersion: v1
    binaryData:
      fill.mts: aW1wb3J0e2V4ZWNGaWxlU3luY31mcm9tIm5vZGU6Y2hpbGRfcHJvY2VzcyI7aW1wb3J0e2Nsb3NlU3luYyxjb3B5RmlsZVN5bmMsY3JlYXRlUmVhZFN0cmVhbSxjcmVhdGVXcml0ZVN0cmVhbSxleGlzdHNTeW5jLGZzdGF0U3luYyxta2RpclN5bmMsb3BlblN5bmMscmVhZGRpclN5bmMscmVhZGxpbmtTeW5jLHJlYWRGaWxlU3luYyxyZWFkU3luYyxyZWFscGF0aFN5bmMscmVuYW1lU3luYyxybVN5bmMsc3RhdFN5bmMsc3ltbGlua1N5bmMsdW5saW5rU3luYyx3cml0ZUZpbGVTeW5jfWZyb20ibm9kZTpmcyI7aW1wb3J0e3RtcGRpcn1mcm9tIm5vZGU6b3MiO2ltcG9ydHtkaXJuYW1lLGlzQWJzb2x1dGUsam9pbixyZWxhdGl2ZX1mcm9tIm5vZGU6cGF0aCI7aW1wb3J0e1JlYWRhYmxlfWZyb20ibm9kZTpzdHJlYW0iO2ltcG9ydHtwaXBlbGluZX1mcm9tIm5vZGU6c3RyZWFtL3Byb21pc2VzIjtpbXBvcnR7ZmlsZVVSTFRvUGF0aH1mcm9tIm5vZGU6dXJsIjtpbXBvcnR7Y3JlYXRlSW5mbGF0ZVJhd31mcm9tIm5vZGU6emxpYiI7ZXhwb3J0IGNvbnN0IEZSQU1FV09SS19ST09UX0VOVj0iQkxPTkdfRlJBTUVXT1JLX1JPT1QiO2V4cG9ydCBjb25zdCBERUZBVUxUX0ZSQU1FV09SS19ST09UPSIvb3B0L2Jsb25nL2NvbW1vbi9kZXBsb3kiO2V4cG9ydCBjb25zdCBGSUxMX0VOVj17cm9vdDoiQkxPTkdfQVJUSUZBQ1RfUk9PVCIsaWRlbnRpdHk6IkJMT05HX0FSVElGQUNUX0lERU5USVRZIixrZWVwOiJCTE9OR19BUlRJRkFDVF9LRUVQIix1cmw6IkJMT05HX0FSVElGQUNUX1VSTCIscGF0aDoiQkxPTkdfQVJUSUZBQ1RfUEFUSCJ9O2V4cG9ydCBjb25zdCBBUlRJRkFDVF9SRUFEWT0iLmJsb25nLWFydGlmYWN0LXJlYWR5IjtsZXQgTElOS19TQ1JJUFQ9ImNyZWF0ZS1saW5rcy5qcyIscmVhZEF0PShmZCxvZmZzZXQsbGVuZ3RoKT0+e2xldCBieXRlcz1CdWZmZXIuYWxsb2MobGVuZ3RoKTtyZXR1cm4gcmVhZFN5bmMoZmQsYnl0ZXMsMCxsZW5ndGgsb2Zmc2V0KSxieXRlc307ZXhwb3J0IGNvbnN0IHVucGFja1ppcD1hc3luYyhhcmNoaXZlLHRhcmdldCk9PntsZXQgZmQ9b3BlblN5bmMoYXJjaGl2ZSwiciIpO3RyeXtsZXQgc2l6ZT1mc3RhdFN5bmMoZmQpLnNpemUsdGFpbExlbmd0aD1NYXRoLm1pbihzaXplLDY1NTU3KSxlbmQ9c2l6ZS10YWlsTGVuZ3RoKyh0YWlsPT57Zm9yKGxldCBhdD10YWlsLmxlbmd0aC0yMjthdD49MDthdC0tKWlmKDB4NjA1NGI1MD09PXRhaWwucmVhZFVJbnQzMkxFKGF0KSlyZXR1cm4gYXQ7dGhyb3cgRXJyb3IoInRoZSBhcmNoaXZlIGhhcyBubyBlbmQgb2YgY2VudHJhbCBkaXJlY3RvcnkgcmVjb3JkOiBpdCBpcyBub3QgYSB6aXAiKX0pKHJlYWRBdChmZCxzaXplLXRhaWxMZW5ndGgsdGFpbExlbmd0aCkpLGNvdW50PXJlYWRBdChmZCxlbmQrMTAsMikucmVhZFVJbnQxNkxFKDApLGRpcmVjdG9yeVNpemU9cmVhZEF0KGZkLGVuZCsxMiw0KS5yZWFkVUludDMyTEUoMCksZGlyZWN0b3J5U3RhcnQ9cmVhZEF0KGZkLGVuZCsxNiw0KS5yZWFkVUludDMyTEUoMCk7aWYoMHhmZmZmZmZmZj09PWRpcmVjdG9yeVNpemV8fDB4ZmZmZmZmZmY9PT1kaXJlY3RvcnlTdGFydHx8ZGlyZWN0b3J5U3RhcnQrZGlyZWN0b3J5U2l6ZT5zaXplKXRocm93IEVycm9yKCJ0aGUgYXJjaGl2ZSBpcyBhIHppcDY0IG9uZSwgb3Igc2F5cyBpdHMgZGlyZWN0b3J5IGlzIG91dHNpZGUgaXQiKTtsZXQgZGlyZWN0b3J5PXJlYWRBdChmZCxkaXJlY3RvcnlTdGFydCxkaXJlY3RvcnlTaXplKSx3aGVyZT1gJHt0YXJnZXR9L2AsY3Vyc29yPTA7Zm9yKGxldCBpbmRleD0wO2luZGV4PGNvdW50O2luZGV4Kyspe2lmKDB4MjAxNGI1MCE9PWRpcmVjdG9yeS5yZWFkVUludDMyTEUoY3Vyc29yKSl0aHJvdyBFcnJvcigidGhlIGFyY2hpdmUgc2F5cyBpdCBob2xkcyBtb3JlIGVudHJpZXMgdGhhbiBpdHMgY2VudHJhbCBkaXJlY3RvcnkgZG9lcyIpO2xldCBmbGFncz1kaXJlY3RvcnkucmVhZFVJbnQxNkxFKGN1cnNvcis4KSxtZXRob2Q9ZGlyZWN0b3J5LnJlYWRVSW50MTZMRShjdXJzb3IrMTApLGNvbXByZXNzZWRTaXplPWRpcmVjdG9yeS5yZWFkVUludDMyTEUoY3Vyc29yKzIwKSx1bmNvbXByZXNzZWRTaXplPWRpcmVjdG9yeS5yZWFkVUludDMyTEUoY3Vyc29yKzI0KSxuYW1lTGVuZ3RoPWRpcmVjdG9yeS5yZWFkVUludDE2TEUoY3Vyc29yKzI4KSxleHRyYUxlbmd0aD1kaXJlY3RvcnkucmVhZFVJbnQxNkxFKGN1cnNvciszMCksY29tbWVudExlbmd0aD1kaXJlY3RvcnkucmVhZFVJbnQxNkxFKGN1cnNvciszMiksbG9jYWw9ZGlyZWN0b3J5LnJlYWRVSW50MzJMRShjdXJzb3IrNDIpLG5hbWU9ZGlyZWN0b3J5LnRvU3RyaW5nKCJ1dGY4IixjdXJzb3IrNDYsY3Vyc29yKzQ2K25hbWVMZW5ndGgpO2lmKGN1cnNvcis9NDYrbmFtZUxlbmd0aCtleHRyYUxlbmd0aCtjb21tZW50TGVuZ3RoLG5hbWUuZW5kc1dpdGgoIi8iKSljb250aW51ZTtpZigxJmZsYWdzKXRocm93IEVycm9yKGAke25hbWV9IGlzIGVuY3J5cHRlZCwgd2hpY2ggdGhpcyByZWFkZXIgZG9lcyBub3QgcmVhZGApO2lmKDB4ZmZmZmZmZmY9PT1jb21wcmVzc2VkU2l6ZXx8MHhmZmZmZmZmZj09PXVuY29tcHJlc3NlZFNpemV8fDB4ZmZmZmZmZmY9PT1sb2NhbCl0aHJvdyBFcnJvcihgJHtuYW1lfSBpcyBhIHppcDY0IGVudHJ5LCB3aGljaCB0aGlzIHJlYWRlciBkb2VzIG5vdCByZWFkYCk7bGV0IHdyaXR0ZW49am9pbih0YXJnZXQsbmFtZSk7aWYoIXdyaXR0ZW4uc3RhcnRzV2l0aCh3aGVyZSkpdGhyb3cgRXJyb3IoYCR7bmFtZX0gd291bGQgYmUgdW5wYWNrZWQgb3V0c2lkZSAke3RhcmdldH1gKTtpZigwIT09bWV0aG9kJiY4IT09bWV0aG9kKXRocm93IEVycm9yKGAke25hbWV9IGlzIGNvbXByZXNzZWQgd2l0aCBtZXRob2QgJHttZXRob2R9LCB3aGljaCB0aGlzIHJlYWRlciBkb2VzIG5vdCByZWFkYCk7aWYobWtkaXJTeW5jKGpvaW4od3JpdHRlbiwiLi4iKSx7cmVjdXJzaXZlOiEwfSksMD09PWNvbXByZXNzZWRTaXplKXt3cml0ZUZpbGVTeW5jKHdyaXR0ZW4sIiIpO2NvbnRpbnVlfWxldCBoZWFkZXI9cmVhZEF0KGZkLGxvY2FsLDMwKSxmcm9tPWxvY2FsKzMwK2hlYWRlci5yZWFkVUludDE2TEUoMjYpK2hlYWRlci5yZWFkVUludDE2TEUoMjgpLHBhY2tlZD1jcmVhdGVSZWFkU3RyZWFtKGFyY2hpdmUse3N0YXJ0OmZyb20sZW5kOmZyb20rY29tcHJlc3NlZFNpemUtMX0pOzA9PT1tZXRob2Q/YXdhaXQgcGlwZWxpbmUocGFja2VkLGNyZWF0ZVdyaXRlU3RyZWFtKHdyaXR0ZW4pKTphd2FpdCBwaXBlbGluZShwYWNrZWQsY3JlYXRlSW5mbGF0ZVJhdygpLGNyZWF0ZVdyaXRlU3RyZWFtKHdyaXR0ZW4pKX19ZmluYWxseXtjbG9zZVN5bmMoZmQpfX07ZXhwb3J0IGNvbnN0IGxpbmtBdD10YXJnZXQ9PntleGlzdHNTeW5jKGpvaW4odGFyZ2V0LExJTktfU0NSSVBUKSkmJmV4ZWNGaWxlU3luYyhwcm9jZXNzLmV4ZWNQYXRoLFtMSU5LX1NDUklQVCwiY3JlYXRlIl0se2N3ZDp0YXJnZXQsc3RkaW86ImluaGVyaXQifSl9O2V4cG9ydCBjb25zdCByZWxhdGl2aXplTGlua3M9dGFyZ2V0PT57bGV0IHJld3JpdHRlbj0wLHdhbGs9ZGlyZWN0b3J5PT57Zm9yKGxldCBlbnRyeSBvZiByZWFkZGlyU3luYyhkaXJlY3Rvcnkse3dpdGhGaWxlVHlwZXM6ITB9KSl7bGV0IHBhdGg9am9pbihkaXJlY3RvcnksZW50cnkubmFtZSk7aWYoZW50cnkuaXNTeW1ib2xpY0xpbmsoKSl7bGV0IHBvaW50c0F0PXJlYWRsaW5rU3luYyhwYXRoKTtpc0Fic29sdXRlKHBvaW50c0F0KSYmKHVubGlua1N5bmMocGF0aCksc3ltbGlua1N5bmMocmVsYXRpdmUoZGlyZWN0b3J5LHBvaW50c0F0KSxwYXRoKSxyZXdyaXR0ZW4rKyl9ZWxzZSBlbnRyeS5pc0RpcmVjdG9yeSgpJiZ3YWxrKHBhdGgpfX07cmV0dXJuIHdhbGsodGFyZ2V0KSxyZXdyaXR0ZW59O2V4cG9ydCBjb25zdCBGUkFNRVdPUktfTElOS19QQUNLQUdFUz1bIkBmZWFzaWJsZW9uZS9ibG9uZyIsIkBmZWFzaWJsZW9uZS9ibG9uZy1mbiJdO2xldCByZWFkSnNvbkZpbGU9cGF0aD0+e3RyeXtyZXR1cm4gSlNPTi5wYXJzZShyZWFkRmlsZVN5bmMocGF0aCwidXRmOCIpKX1jYXRjaHtyZXR1cm59fTtleHBvcnQgY29uc3QgaXNGaWx0ZXJlZEFydGlmYWN0PXRhcmdldD0+e2xldCBtZXRhZGF0YT1yZWFkSnNvbkZpbGUoam9pbih0YXJnZXQsImV4dHJhY3Rvci1tZXRhZGF0YS5qc29uIikpO2lmKCFtZXRhZGF0YXx8IUFycmF5LmlzQXJyYXkobWV0YWRhdGEucHJvamVjdHMpKXJldHVybiExO2xldCBuYW1lcz1uZXcgU2V0KG1ldGFkYXRhLnByb2plY3RzLm1hcChwcm9qZWN0PT5wcm9qZWN0LnByb2plY3ROYW1lKSk7cmV0dXJuIUZSQU1FV09SS19MSU5LX1BBQ0tBR0VTLnNvbWUobmFtZT0+bmFtZXMuaGFzKG5hbWUpKX07ZXhwb3J0IGNvbnN0IGxpbmtGcmFtZXdvcms9KHRhcmdldCxmcmFtZXdvcmtSb290PXByb2Nlc3MuZW52W0ZSQU1FV09SS19ST09UX0VOVl18fERFRkFVTFRfRlJBTUVXT1JLX1JPT1QpPT57bGV0IG1ldGFkYXRhUGF0aD1qb2luKGZyYW1ld29ya1Jvb3QsImV4dHJhY3Rvci1tZXRhZGF0YS5qc29uIiksbWV0YWRhdGE9cmVhZEpzb25GaWxlKGpvaW4oZnJhbWV3b3JrUm9vdCwiZXh0cmFjdG9yLW1ldGFkYXRhLmpzb24iKSk7aWYoIW1ldGFkYXRhKXRocm93IEVycm9yKGBmcmFtZXdvcmsgbWV0YWRhdGEgbm90IGZvdW5kIGF0ICR7bWV0YWRhdGFQYXRofTsgc2V0ICR7RlJBTUVXT1JLX1JPT1RfRU5WfSB0byB0aGUgZGVwbG95ZWQgZnJhbWV3b3JrIHJvb3QgKGRlZmF1bHQgJHtERUZBVUxUX0ZSQU1FV09SS19ST09UfSlgKTtsZXQgbGlua2VkPVtdO2ZvcihsZXQgcGFja2FnZU5hbWUgb2YgRlJBTUVXT1JLX0xJTktfUEFDS0FHRVMpe2xldCBwcm9qZWN0PW1ldGFkYXRhLnByb2plY3RzPy5maW5kKGl0ZW09Pml0ZW0ucHJvamVjdE5hbWU9PT1wYWNrYWdlTmFtZSk7aWYoIXByb2plY3Q/LnBhdGgpdGhyb3cgRXJyb3IoYGZyYW1ld29yayBtZXRhZGF0YSBhdCAke21ldGFkYXRhUGF0aH0gZG9lcyBub3QgbGlzdCAke3BhY2thZ2VOYW1lfWApO2xldCBsaW5rUGF0aD1qb2luKHRhcmdldCwibm9kZV9tb2R1bGVzIiwuLi5wYWNrYWdlTmFtZS5zcGxpdCgiLyIpKTtta2RpclN5bmMoZGlybmFtZShsaW5rUGF0aCkse3JlY3Vyc2l2ZTohMH0pLHJtU3luYyhsaW5rUGF0aCx7cmVjdXJzaXZlOiEwLGZvcmNlOiEwfSk7bGV0IHNvdXJjZT1qb2luKGZyYW1ld29ya1Jvb3QscHJvamVjdC5wYXRoKTtzeW1saW5rU3luYyhzb3VyY2UsbGlua1BhdGgpLGxpbmtlZC5wdXNoKGAke3BhY2thZ2VOYW1lfSAtPiAke3NvdXJjZX1gKX1yZXR1cm4gbGlua2VkfTtleHBvcnQgY29uc3QgY29weVRyZWU9KHNvdXJjZSx0YXJnZXQpPT57Zm9yKGxldCBlbnRyeSBvZiByZWFkZGlyU3luYyhzb3VyY2UpKXtsZXQgZnJvbT1qb2luKHNvdXJjZSxlbnRyeSksdG89am9pbih0YXJnZXQsZW50cnkpO3N0YXRTeW5jKGZyb20pLmlzRGlyZWN0b3J5KCk/KG1rZGlyU3luYyh0byx7cmVjdXJzaXZlOiEwfSksY29weVRyZWUoZnJvbSx0bykpOmNvcHlGaWxlU3luYyhmcm9tLHRvKX19O2V4cG9ydCBjb25zdCBkb3dubG9hZD1hc3luYyh1cmwsdG8pPT57bGV0IGFuc3dlcj1hd2FpdCBmZXRjaCh1cmwpO2lmKCFhbnN3ZXIub2t8fCFhbnN3ZXIuYm9keSl0aHJvdyBFcnJvcihgdGhlIGFydGlmYWN0IGF0ICR7dXJsfSBhbnN3ZXJlZCAke2Fuc3dlci5zdGF0dXN9ICR7YW5zd2VyLnN0YXR1c1RleHR9YCk7bGV0IGJvZHk9YW5zd2VyLmJvZHk7YXdhaXQgcGlwZWxpbmUoUmVhZGFibGUuZnJvbShib2R5KSxjcmVhdGVXcml0ZVN0cmVhbSh0bykpfTtleHBvcnQgY29uc3QgZmlsbEFydGlmYWN0PWFzeW5jIHJlcXVlc3Q9PntsZXR7c291cmNlLHRhcmdldH09cmVxdWVzdDtpZihybVN5bmMoam9pbih0YXJnZXQsQVJUSUZBQ1RfUkVBRFkpLHtmb3JjZTohMH0pLHJtU3luYyh0YXJnZXQse3JlY3Vyc2l2ZTohMCxmb3JjZTohMH0pLG1rZGlyU3luYyh0YXJnZXQse3JlY3Vyc2l2ZTohMH0pLHNvdXJjZS5wYXRoKWNvcHlUcmVlKHNvdXJjZS5wYXRoLHRhcmdldCk7ZWxzZSBpZihzb3VyY2UudXJsKXtsZXQgYXJjaGl2ZT1qb2luKHRtcGRpcigpLGBibG9uZy1hcnRpZmFjdC0ke3Byb2Nlc3MucGlkfS56aXBgKTt0cnl7YXdhaXQgZG93bmxvYWQoc291cmNlLnVybCxhcmNoaXZlKSxhd2FpdCB1bnBhY2taaXAoYXJjaGl2ZSx0YXJnZXQpfWZpbmFsbHl7cm1TeW5jKGFyY2hpdmUse2ZvcmNlOiEwfSl9fWVsc2UgdGhyb3cgRXJyb3IoInRoZSBhcnRpZmFjdCBuYW1lcyBuZWl0aGVyIGEgdXJsIHRvIGZldGNoIG5vciBhIHBhdGggdG8gcmVhZCIpO2xpbmtBdCh0YXJnZXQpLHJlbGF0aXZpemVMaW5rcyh0YXJnZXQpLGlzRmlsdGVyZWRBcnRpZmFjdCh0YXJnZXQpJiZsaW5rRnJhbWV3b3JrKHRhcmdldCksd3JpdGVGaWxlU3luYyhqb2luKHRhcmdldCxBUlRJRkFDVF9SRUFEWSksIiIpLHZvaWQgMCE9PXJlcXVlc3Qua2VlcCYma2VlcE5ld2VzdChkaXJuYW1lKHRhcmdldCkscmVxdWVzdC5rZWVwKX07ZXhwb3J0IGNvbnN0IGtlZXBOZXdlc3Q9KHJvb3Qsa2VlcCk9Pntmb3IobGV0e25hbWV9b2YgcmVhZGRpclN5bmMocm9vdCx7d2l0aEZpbGVUeXBlczohMH0pLmZpbHRlcihlbnRyeT0+ZW50cnkuaXNEaXJlY3RvcnkoKSkubWFwKGVudHJ5PT4oe25hbWU6ZW50cnkubmFtZSxhdDpzdGF0U3luYyhqb2luKHJvb3QsZW50cnkubmFtZSkpLm10aW1lTXN9KSkuc29ydCgobGVmdCxyaWdodCk9PnJpZ2h0LmF0LWxlZnQuYXQpLnNsaWNlKGtlZXApKXJtU3luYyhqb2luKHJvb3QsbmFtZSkse3JlY3Vyc2l2ZTohMCxmb3JjZTohMH0pfTtleHBvcnQgY29uc3QgZHJvcFN0YWxlU3RhZ2luZz0ocm9vdCxvbGRlclRoYW5Ncz0zNmU1KT0+e2xldCBub3c9RGF0ZS5ub3coKTtmb3IobGV0IGVudHJ5IG9mIHJlYWRkaXJTeW5jKHJvb3Qse3dpdGhGaWxlVHlwZXM6ITB9KSllbnRyeS5pc0RpcmVjdG9yeSgpJiZlbnRyeS5uYW1lLnN0YXJ0c1dpdGgoIi5zdGFnaW5nLSIpJiYobm93LXN0YXRTeW5jKGpvaW4ocm9vdCxlbnRyeS5uYW1lKSkubXRpbWVNczxvbGRlclRoYW5Nc3x8cm1TeW5jKGpvaW4ocm9vdCxlbnRyeS5uYW1lKSx7cmVjdXJzaXZlOiEwLGZvcmNlOiEwfSkpfTtleHBvcnQgY29uc3QgZmlsbEZyb21FbnZpcm9ubWVudD1hc3luYygpPT57bGV0IGVudj1wcm9jZXNzLmVudixyb290PWVudltGSUxMX0VOVi5yb290XSxpZGVudGl0eT1lbnZbRklMTF9FTlYuaWRlbnRpdHldLGtlZXA9ZW52W0ZJTExfRU5WLmtlZXBdO2lmKCFyb290fHwhaWRlbnRpdHl8fCFrZWVwKXRocm93IEVycm9yKGAke0ZJTExfRU5WLnJvb3R9LCAke0ZJTExfRU5WLmlkZW50aXR5fSBhbmQgJHtGSUxMX0VOVi5rZWVwfSBhcmUgYWxsIHJlcXVpcmVkYCk7bGV0IHRhcmdldD1qb2luKHJvb3QsaWRlbnRpdHkpO2lmKGV4aXN0c1N5bmMoam9pbih0YXJnZXQsQVJUSUZBQ1RfUkVBRFkpKSlyZXR1cm47bGV0IHN0YWdpbmc9am9pbihyb290LGAuc3RhZ2luZy0ke2lkZW50aXR5fWApO3JtU3luYyhzdGFnaW5nLHtyZWN1cnNpdmU6ITAsZm9yY2U6ITB9KSxta2RpclN5bmMoc3RhZ2luZyx7cmVjdXJzaXZlOiEwfSksYXdhaXQgZmlsbEFydGlmYWN0KHtzb3VyY2U6ZW52W0ZJTExfRU5WLnBhdGhdP3twYXRoOmVudltGSUxMX0VOVi5wYXRoXX06e3VybDplbnZbRklMTF9FTlYudXJsXT8/IiJ9LHRhcmdldDpzdGFnaW5nLGtlZXA6TnVtYmVyKGtlZXApfSkscm1TeW5jKHRhcmdldCx7cmVjdXJzaXZlOiEwLGZvcmNlOiEwfSkscmVuYW1lU3luYyhzdGFnaW5nLHRhcmdldCksZHJvcFN0YWxlU3RhZ2luZyhyb290KX07KCgpPT57bGV0IGVudHJ5PXByb2Nlc3MuYXJndlsxXTtpZighZW50cnkpcmV0dXJuITE7dHJ5e3JldHVybiByZWFscGF0aFN5bmMoZW50cnkpPT09ZmlsZVVSTFRvUGF0aChpbXBvcnQubWV0YS51cmwpfWNhdGNoe3JldHVybiExfX0pKCkmJmF3YWl0IGZpbGxGcm9tRW52aXJvbm1lbnQoKTs=
    kind: ConfigMap
    metadata:
      labels:
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/spec-hash: e704947b543bd8f0
      name: fill-script
      namespace: blong-suite
    
  ),
  "configmaps/kustomization.yaml": String(
    apiVersion: kustomize.config.k8s.io/v1beta1
    kind: Kustomization
    resources:
      - blong-api-docs.yaml
      - fill-script.yaml
    
  ),
  "deployments/kustomization.yaml": String(
    apiVersion: kustomize.config.k8s.io/v1beta1
    kind: Kustomization
    resources:
      - kustomize.yaml
    
  ),
  "deployments/kustomize.yaml": String(
    apiVersion: apps/v1
    kind: Deployment
    metadata:
      labels:
        app.kubernetes.io/instance: kustomize
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/spec-hash: 43121474b0330293
      name: kustomize
      namespace: blong-suite
    spec:
      replicas: 1
      selector:
        matchLabels:
          app.kubernetes.io/instance: kustomize
          app.kubernetes.io/part-of: blong-suite
      template:
        metadata:
          labels:
            app.kubernetes.io/instance: kustomize
            app.kubernetes.io/managed-by: blong-kustomize
            app.kubernetes.io/name: blong-suite
            app.kubernetes.io/part-of: blong-suite
            app.kubernetes.io/version: 1.0.0
            blong.feasible.one/namespace-blong: "true"
            blong.feasible.one/namespace-identity: "true"
            blong.feasible.one/namespace-kustomize: "true"
            blong.feasible.one/namespace-login: "true"
            blong.feasible.one/namespace-session: "true"
        spec:
          containers:
            - args:
                - /opt/deploy/suite/index.ts
                - release
                - --kustomize.orchestrator
                - --kustomize.gateway
                - --srv.orchestrator
                - --browser.serverConfig
                - --browser.gateway
                - --blong.adapter
                - --blong.orchestrator
                - --blong.gateway
              env:
                - name: BLONG_ENV
                  value: release
                - name: BLONG_NAMESPACE
                  valueFrom:
                    fieldRef:
                      fieldPath: metadata.namespace
                - name: BLONG_MASTER_KEY
                  valueFrom:
                    secretKeyRef:
                      key: BLONG_MASTER_KEY
                      name: blong-master-key
              image: ghcr.io/feasibleone/blong-gogo:latest
              livenessProbe:
                tcpSocket:
                  port: rpc
              name: blong
              ports:
                - containerPort: 8091
                  name: rpc
                  protocol: TCP
                - containerPort: 8080
                  name: http
                  protocol: TCP
              readinessProbe:
                tcpSocket:
                  port: rpc
              resources:
                limits:
                  cpu: "1"
                  memory: 512Mi
                requests:
                  cpu: 50m
                  memory: 128Mi
              volumeMounts:
                - mountPath: /opt/deploy/suite
                  name: suite
                  readOnly: true
                - mountPath: /home/node/.blong_releaserc
                  name: releaserc-home
                  readOnly: true
                  subPath: .blong_releaserc
                - mountPath: /etc/blong_releaserc
                  name: releaserc-site
                  readOnly: true
                  subPath: blong_releaserc
                - mountPath: /home/node/.config/blong_release/
                  name: secrets
                  readOnly: true
                - mountPath: /etc/blong/api-docs
                  name: api-docs
                  readOnly: true
          serviceAccountName: blong
          volumes:
            - hostPath:
                path: /var/lib/blong/suites/blong-suite/1.0.0
                type: Directory
              name: suite
            - name: releaserc-home
              secret:
                items:
                  - key: .blong_releaserc
                    path: .blong_releaserc
                optional: true
                secretName: blong-releaserc
            - name: releaserc-site
              secret:
                items:
                  - key: blong_releaserc
                    path: blong_releaserc
                optional: true
                secretName: blong-releaserc-etc
            - name: secrets
              secret:
                items:
                  - key: config
                    path: config
                optional: true
                secretName: blong-secrets
            - configMap:
                name: blong-api-docs
              name: api-docs
    
  ),
  "kustomization.yaml": String(
    apiVersion: kustomize.config.k8s.io/v1beta1
    kind: Kustomization
    labels:
      - includeSelectors: false
        pairs:
          app.kubernetes.io/managed-by: blong-kustomize
          app.kubernetes.io/name: blong-suite
          app.kubernetes.io/part-of: blong-suite
          app.kubernetes.io/version: 1.0.0
    resources:
      - cache
      - configmaps
      - deployments
      - namespaces
      - services
    
  ),
  "namespaces/blong-suite.yaml": String(
    apiVersion: v1
    kind: Namespace
    metadata:
      labels:
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/spec-hash: 838762d903bd204e
      name: blong-suite
    
  ),
  "namespaces/kustomization.yaml": String(
    apiVersion: kustomize.config.k8s.io/v1beta1
    kind: Kustomization
    resources:
      - blong-suite.yaml
    
  ),
  "services/blong.yaml": String(
    apiVersion: v1
    kind: Service
    metadata:
      labels:
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/spec-hash: 49cf8700f51275dc
      name: blong
      namespace: blong-suite
    spec:
      ports:
        - name: rpc
          port: 8091
          protocol: TCP
          targetPort: rpc
        - name: http
          port: 8080
          protocol: TCP
          targetPort: http
      selector:
        app.kubernetes.io/part-of: blong-suite
        blong.feasible.one/namespace-blong: "true"
      type: ClusterIP
    
  ),
  "services/identity.yaml": String(
    apiVersion: v1
    kind: Service
    metadata:
      labels:
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/spec-hash: 1a84b68d6226e1a7
      name: identity
      namespace: blong-suite
    spec:
      ports:
        - name: rpc
          port: 8091
          protocol: TCP
          targetPort: rpc
        - name: http
          port: 8080
          protocol: TCP
          targetPort: http
      selector:
        app.kubernetes.io/instance: kustomize
        app.kubernetes.io/part-of: blong-suite
      type: ClusterIP
    
  ),
  "services/kustomization.yaml": String(
    apiVersion: kustomize.config.k8s.io/v1beta1
    kind: Kustomization
    resources:
      - blong.yaml
      - identity.yaml
      - kustomize.yaml
      - login.yaml
      - session.yaml
    
  ),
  "services/kustomize.yaml": String(
    apiVersion: v1
    kind: Service
    metadata:
      labels:
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/spec-hash: 10724c0b6fb6ad1e
      name: kustomize
      namespace: blong-suite
    spec:
      ports:
        - name: rpc
          port: 8091
          protocol: TCP
          targetPort: rpc
        - name: http
          port: 8080
          protocol: TCP
          targetPort: http
      selector:
        app.kubernetes.io/instance: kustomize
        app.kubernetes.io/part-of: blong-suite
      type: ClusterIP
    
  ),
  "services/login.yaml": String(
    apiVersion: v1
    kind: Service
    metadata:
      labels:
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/spec-hash: 43f676f758986c93
      name: login
      namespace: blong-suite
    spec:
      ports:
        - name: rpc
          port: 8091
          protocol: TCP
          targetPort: rpc
        - name: http
          port: 8080
          protocol: TCP
          targetPort: http
      selector:
        app.kubernetes.io/instance: kustomize
        app.kubernetes.io/part-of: blong-suite
      type: ClusterIP
    
  ),
  "services/session.yaml": String(
    apiVersion: v1
    kind: Service
    metadata:
      labels:
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/spec-hash: f19d81935adbc250
      name: session
      namespace: blong-suite
    spec:
      ports:
        - name: rpc
          port: 8091
          protocol: TCP
          targetPort: rpc
        - name: http
          port: 8080
          protocol: TCP
          targetPort: http
      selector:
        app.kubernetes.io/instance: kustomize
        app.kubernetes.io/part-of: blong-suite
      type: ClusterIP
    
  ),
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > olderJobAttemptsArePrunedByRetention > obsolescence 1`] = `
Object {
  "sweptKinds": 11,
  "versionNamedLeftAlone": Array [
    "the-alias",
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > olderJobAttemptsArePrunedByRetention > prunable 1`] = `
Object {
  "deploymentInsideTheSuite": Array [
    "in-the-suite-too",
  ],
  "insideSuite": Array [
    "in-the-suite",
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > olderJobAttemptsArePrunedByRetention > retention 1`] = `
Object {
  "attemptFallback": 5,
  "belowRetention": Array [],
  "declared": 3,
  "deploymentReplaced": true,
  "jobReplaced": false,
  "pastRetention": Array [
    "shop-migrate-0",
    "shop-migrate-1",
  ],
  "volumeFallback": 3,
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > oneIngressPerHost > ingresses 1`] = `
Object {
  "hosts": Object {
    "ingresses/api-shop-example.yaml": Object {
      "annotations": undefined,
      "host": "api.shop.example",
      "paths": Array [
        Object {
          "backend": Object {
            "service": Object {
              "name": "api-svc",
              "port": Object {
                "number": 8080,
              },
            },
          },
          "path": "/",
          "pathType": "Prefix",
        },
      ],
      "tls": Array [
        Object {
          "hosts": Array [
            "api.shop.example",
          ],
          "secretName": "api-tls",
        },
      ],
    },
    "ingresses/hooks-shop-example.yaml": Object {
      "annotations": undefined,
      "host": "hooks.shop.example",
      "paths": Array [
        Object {
          "backend": Object {
            "service": Object {
              "name": "shop",
              "port": Object {
                "number": 8080,
              },
            },
          },
          "path": "/webhook",
          "pathType": "Prefix",
        },
      ],
      "tls": undefined,
    },
    "ingresses/ui-shop-example.yaml": Object {
      "annotations": Object {
        "nginx.ingress.kubernetes.io/auth-realm": "blong deployment UI",
        "nginx.ingress.kubernetes.io/auth-secret": "ui-auth",
        "nginx.ingress.kubernetes.io/auth-type": "basic",
      },
      "host": "ui.shop.example",
      "paths": Array [
        Object {
          "backend": Object {
            "service": Object {
              "name": "store-http",
              "port": Object {
                "number": 8080,
              },
            },
          },
          "path": "/shop",
          "pathType": "Prefix",
        },
        Object {
          "backend": Object {
            "service": Object {
              "name": "store-http",
              "port": Object {
                "number": 8080,
              },
            },
          },
          "path": "/rpc/",
          "pathType": "Prefix",
        },
      ],
      "tls": undefined,
    },
  },
  "ingressFiles": Array [
    "ingresses/api-shop-example.yaml",
    "ingresses/hooks-shop-example.yaml",
    "ingresses/ui-shop-example.yaml",
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > theAttemptNameIgnoresHowTheIntentsWereSpelled > attemptNames 1`] = `
Object {
  "debug": "-migrate-9.9.9-44d5dc7c",
  "legacy": "-migrate-9.9.9-20c58a04",
  "omitted": "-migrate-9.9.9-20c58a04",
  "spelled": "-migrate-9.9.9-20c58a04",
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > theClusterSuppliesTheConfigurationAsFiles > clusterConfiguration 1`] = `
Object {
  "deployments/kustomize.yaml": Array [
    Object {
      "env": Array [
        "BLONG_ENV=release",
        "BLONG_NAMESPACE=undefined",
        "BLONG_MASTER_KEY=undefined",
      ],
      "mounts": Array [
        Object {
          "mountPath": "/opt/deploy/suite",
          "optional": undefined,
          "secretName": undefined,
        },
        Object {
          "mountPath": "/home/node/.blong_releaserc",
          "optional": true,
          "secretName": "blong-releaserc",
        },
        Object {
          "mountPath": "/etc/blong_releaserc",
          "optional": true,
          "secretName": "blong-releaserc-etc",
        },
        Object {
          "mountPath": "/home/node/.config/blong_release/",
          "optional": true,
          "secretName": "blong-secrets",
        },
        Object {
          "mountPath": "/etc/blong/api-docs",
          "optional": undefined,
          "secretName": undefined,
        },
      ],
    },
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > theMigrationStepReadsTheFileItMounts > migrationArgs 1`] = `
Object {
  "args": Array [
    "/opt/deploy/suite/index.ts",
    "upgrade",
    "release",
  ],
  "custom": Array [
    "/opt/deploy/suite/index.ts",
    "upgrade",
    "custom",
    "release",
  ],
  "devOnly": Array [
    "/opt/deploy/suite/index.ts",
    "upgrade",
    "upgrade",
    "release",
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > theOperatorIsInstalledOnceForTheCluster > operatorInstall 1`] = `
Object {
  "addressedIngress": Object {
    "apiVersion": "networking.k8s.io/v1",
    "kind": "Ingress",
    "metadata": Object {
      "labels": Object {
        "app.kubernetes.io/managed-by": "blong-kustomize",
        "app.kubernetes.io/name": "blong-operator",
        "app.kubernetes.io/part-of": "blong-operator",
        "app.kubernetes.io/version": "9.9.9",
        "blong.feasible.one/spec-hash": "c175656b8713499c",
      },
      "name": "blong-operator-test",
      "namespace": "blong-system",
    },
    "spec": Object {
      "rules": Array [
        Object {
          "host": "blong-operator.test",
          "http": Object {
            "paths": Array [
              Object {
                "backend": Object {
                  "service": Object {
                    "name": "blong-operator",
                    "port": Object {
                      "number": 8080,
                    },
                  },
                },
                "path": "/",
                "pathType": "Prefix",
              },
            ],
          },
        },
      ],
    },
  },
  "authReview": Array [
    Array [
      "tokenreviews",
      Array [
        "create",
      ],
    ],
    Array [
      "subjectaccessreviews",
      Array [
        "create",
      ],
    ],
  ],
  "installFiles": Array [
    "cache/kustomization.yaml",
    "cache/shop-fill-9.9.9-node-a.yaml",
    "cache/shop-fill-9.9.9-node-b.yaml",
    "configmaps/fill-script.yaml",
    "configmaps/kustomization.yaml",
    "crd/blongdeployment-crd.yaml",
    "crd/kustomization.yaml",
    "deployments/blong-operator.yaml",
    "deployments/kustomization.yaml",
    "kustomization.yaml",
    "namespaces/blong-system.yaml",
    "namespaces/kustomization.yaml",
    "rbac/blong-operator-clusterrole.yaml",
    "rbac/blong-operator-clusterrolebinding.yaml",
    "rbac/blong-operator-role.yaml",
    "rbac/blong-operator-rolebinding.yaml",
    "rbac/blong-operator-service-account.yaml",
    "rbac/kustomization.yaml",
    "services/blong-operator.yaml",
    "services/kustomization.yaml",
    "volumes/blong-operator-artifacts.yaml",
    "volumes/kustomization.yaml",
  ],
  "ports": Array [
    Object {
      "name": "rpc",
      "port": 8091,
      "protocol": "TCP",
      "targetPort": "rpc",
    },
    Object {
      "name": "http",
      "port": 8080,
      "protocol": "TCP",
      "targetPort": "http",
    },
  ],
  "selector": Object {
    "app.kubernetes.io/instance": "blong-operator",
    "app.kubernetes.io/part-of": "blong-operator",
  },
  "suiteFiles": Array [
    "blongdeployment.yaml",
    "cache/kustomization.yaml",
    "cache/shop-fill-9.9.9-node-a.yaml",
    "cache/shop-fill-9.9.9-node-b.yaml",
    "configmaps/blong-api-docs.yaml",
    "configmaps/fill-script.yaml",
    "configmaps/kustomization.yaml",
    "kustomization.yaml",
    "namespaces/kustomization.yaml",
    "namespaces/shop-suite.yaml",
  ],
  "waits": Array [],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > theTreeCarriesWhatARealmDeclares > realmDeclarations 1`] = `
Object {
  "generatedFolders": Array [
    "assets/kustomization.yaml",
    "secrets/kustomization.yaml",
  ],
  "mounted": Array [
    Object {
      "hostPath": Object {
        "path": "/var/lib/blong/suites/shop/9.9.9",
        "type": "Directory",
      },
      "name": "suite",
    },
    Object {
      "name": "shop-data",
      "persistentVolumeClaim": Object {
        "claimName": "shop-data",
      },
    },
    Object {
      "name": "releaserc-home",
      "secret": Object {
        "items": Array [
          Object {
            "key": ".blong_releaserc",
            "path": ".blong_releaserc",
          },
        ],
        "optional": true,
        "secretName": "blong-releaserc",
      },
    },
    Object {
      "name": "releaserc-site",
      "secret": Object {
        "items": Array [
          Object {
            "key": "blong_releaserc",
            "path": "blong_releaserc",
          },
        ],
        "optional": true,
        "secretName": "blong-releaserc-etc",
      },
    },
    Object {
      "name": "secrets",
      "secret": Object {
        "items": Array [
          Object {
            "key": "config",
            "path": "config",
          },
        ],
        "optional": true,
        "secretName": "blong-secrets",
      },
    },
    Object {
      "configMap": Object {
        "name": "blong-api-docs",
      },
      "name": "api-docs",
    },
  ],
  "mounts": Array [
    Array [
      Object {
        "mountPath": "/opt/deploy/suite",
        "name": "suite",
        "readOnly": true,
      },
      Object {
        "mountPath": "/var/lib/shop",
        "name": "shop-data",
      },
      Object {
        "mountPath": "/home/node/.blong_releaserc",
        "name": "releaserc-home",
        "readOnly": true,
        "subPath": ".blong_releaserc",
      },
      Object {
        "mountPath": "/etc/blong_releaserc",
        "name": "releaserc-site",
        "readOnly": true,
        "subPath": "blong_releaserc",
      },
      Object {
        "mountPath": "/home/node/.config/blong_release/",
        "name": "secrets",
        "readOnly": true,
      },
      Object {
        "mountPath": "/etc/blong/api-docs",
        "name": "api-docs",
        "readOnly": true,
      },
    ],
  ],
  "secret": Object {
    "apiVersion": "kustomize.config.k8s.io/v1beta1",
    "kind": "Kustomization",
    "namespace": "shop-suite",
    "secretGenerator": Array [
      Object {
        "envs": Array [
          "shop-db.env",
        ],
        "name": "shop-db",
      },
    ],
  },
  "volumes": Array [
    "volumes/kustomization.yaml",
    "volumes/shop-data.yaml",
  ],
}
`

exports[`index.test.ts > TAP > kustomize flow (server) > tree generate > theVersionLabelIsTheSuitesOwn > versionLabels 1`] = `
Object {
  "declared": "9.8.7",
}
`
