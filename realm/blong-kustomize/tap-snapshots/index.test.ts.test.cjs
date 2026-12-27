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
        "kustomize.error",
        "kustomize.lukaot",
        "kustomize.adapter",
        "srv.orchestrator",
        "browser.serverConfig",
        "browser.gateway",
        "srv.lukaot",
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
  "prometheus": Object {
    "scrape": true,
  },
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
      fill.mts: aW1wb3J0e2V4ZWNGaWxlU3luY31mcm9tIm5vZGU6Y2hpbGRfcHJvY2VzcyI7aW1wb3J0e2Nob3duU3luYyxjbG9zZVN5bmMsY29weUZpbGVTeW5jLGNyZWF0ZVJlYWRTdHJlYW0sY3JlYXRlV3JpdGVTdHJlYW0sZXhpc3RzU3luYyxmc3RhdFN5bmMsbGNob3duU3luYyxta2RpclN5bmMsb3BlblN5bmMscmVhZGRpclN5bmMscmVhZEZpbGVTeW5jLHJlYWRsaW5rU3luYyxyZWFkU3luYyxyZWFscGF0aFN5bmMscmVuYW1lU3luYyxybVN5bmMsc3RhdFN5bmMsc3ltbGlua1N5bmMsdW5saW5rU3luYyx3cml0ZUZpbGVTeW5jfWZyb20ibm9kZTpmcyI7aW1wb3J0e3RtcGRpcn1mcm9tIm5vZGU6b3MiO2ltcG9ydHtiYXNlbmFtZSxkaXJuYW1lLGlzQWJzb2x1dGUsam9pbixyZWxhdGl2ZX1mcm9tIm5vZGU6cGF0aCI7aW1wb3J0e1JlYWRhYmxlfWZyb20ibm9kZTpzdHJlYW0iO2ltcG9ydHtwaXBlbGluZX1mcm9tIm5vZGU6c3RyZWFtL3Byb21pc2VzIjtpbXBvcnR7ZmlsZVVSTFRvUGF0aH1mcm9tIm5vZGU6dXJsIjtpbXBvcnR7Y3JlYXRlSW5mbGF0ZVJhd31mcm9tIm5vZGU6emxpYiI7ZXhwb3J0IGNvbnN0IEZSQU1FV09SS19ST09UX0VOVj0iQkxPTkdfRlJBTUVXT1JLX1JPT1QiO2V4cG9ydCBjb25zdCBERUZBVUxUX0ZSQU1FV09SS19ST09UPSIvb3B0L2Jsb25nL2NvbW1vbi9kZXBsb3kiO2V4cG9ydCBjb25zdCBGSUxMX0VOVj17cm9vdDoiQkxPTkdfQVJUSUZBQ1RfUk9PVCIsaWRlbnRpdHk6IkJMT05HX0FSVElGQUNUX0lERU5USVRZIixrZWVwOiJCTE9OR19BUlRJRkFDVF9LRUVQIix1cmw6IkJMT05HX0FSVElGQUNUX1VSTCIscGF0aDoiQkxPTkdfQVJUSUZBQ1RfUEFUSCJ9O2V4cG9ydCBjb25zdCBBUlRJRkFDVF9SRUFEWT0iLmJsb25nLWFydGlmYWN0LXJlYWR5IjtleHBvcnQgY29uc3QgQVJUSUZBQ1RfVUlEPTFlMztleHBvcnQgY29uc3QgQVJUSUZBQ1RfR0lEPTFlMztleHBvcnQgY29uc3QgY2hvd25UcmVlPSh0YXJnZXQsdWlkLGdpZCk9Pntmb3IobGV0IGVudHJ5IG9mIHJlYWRkaXJTeW5jKHRhcmdldCx7d2l0aEZpbGVUeXBlczohMH0pKXtsZXQgcGF0aD1qb2luKHRhcmdldCxlbnRyeS5uYW1lKTtlbnRyeS5pc0RpcmVjdG9yeSgpPyhjaG93blRyZWUocGF0aCx1aWQsZ2lkKSxjaG93blN5bmMocGF0aCx1aWQsZ2lkKSk6bGNob3duU3luYyhwYXRoLHVpZCxnaWQpfWNob3duU3luYyh0YXJnZXQsdWlkLGdpZCl9O2xldCBMSU5LX1NDUklQVD0iY3JlYXRlLWxpbmtzLmpzIixyZWFkQXQ9KGZkLG9mZnNldCxsZW5ndGgpPT57bGV0IGJ5dGVzPUJ1ZmZlci5hbGxvYyhsZW5ndGgpO3JldHVybiByZWFkU3luYyhmZCxieXRlcywwLGxlbmd0aCxvZmZzZXQpLGJ5dGVzfTtleHBvcnQgY29uc3QgdW5wYWNrWmlwPWFzeW5jKGFyY2hpdmUsdGFyZ2V0KT0+e2xldCBmZD1vcGVuU3luYyhhcmNoaXZlLCJyIik7dHJ5e2xldCBzaXplPWZzdGF0U3luYyhmZCkuc2l6ZSx0YWlsTGVuZ3RoPU1hdGgubWluKHNpemUsNjU1NTcpLGVuZD1zaXplLXRhaWxMZW5ndGgrKHRhaWw9Pntmb3IobGV0IGF0PXRhaWwubGVuZ3RoLTIyO2F0Pj0wO2F0LS0paWYoMHg2MDU0YjUwPT09dGFpbC5yZWFkVUludDMyTEUoYXQpKXJldHVybiBhdDt0aHJvdyBFcnJvcigidGhlIGFyY2hpdmUgaGFzIG5vIGVuZCBvZiBjZW50cmFsIGRpcmVjdG9yeSByZWNvcmQ6IGl0IGlzIG5vdCBhIHppcCIpfSkocmVhZEF0KGZkLHNpemUtdGFpbExlbmd0aCx0YWlsTGVuZ3RoKSksY291bnQ9cmVhZEF0KGZkLGVuZCsxMCwyKS5yZWFkVUludDE2TEUoMCksZGlyZWN0b3J5U2l6ZT1yZWFkQXQoZmQsZW5kKzEyLDQpLnJlYWRVSW50MzJMRSgwKSxkaXJlY3RvcnlTdGFydD1yZWFkQXQoZmQsZW5kKzE2LDQpLnJlYWRVSW50MzJMRSgwKTtpZigweGZmZmZmZmZmPT09ZGlyZWN0b3J5U2l6ZXx8MHhmZmZmZmZmZj09PWRpcmVjdG9yeVN0YXJ0fHxkaXJlY3RvcnlTdGFydCtkaXJlY3RvcnlTaXplPnNpemUpdGhyb3cgRXJyb3IoInRoZSBhcmNoaXZlIGlzIGEgemlwNjQgb25lLCBvciBzYXlzIGl0cyBkaXJlY3RvcnkgaXMgb3V0c2lkZSBpdCIpO2xldCBkaXJlY3Rvcnk9cmVhZEF0KGZkLGRpcmVjdG9yeVN0YXJ0LGRpcmVjdG9yeVNpemUpLHdoZXJlPWAke3RhcmdldH0vYCxjdXJzb3I9MDtmb3IobGV0IGluZGV4PTA7aW5kZXg8Y291bnQ7aW5kZXgrKyl7aWYoMHgyMDE0YjUwIT09ZGlyZWN0b3J5LnJlYWRVSW50MzJMRShjdXJzb3IpKXRocm93IEVycm9yKCJ0aGUgYXJjaGl2ZSBzYXlzIGl0IGhvbGRzIG1vcmUgZW50cmllcyB0aGFuIGl0cyBjZW50cmFsIGRpcmVjdG9yeSBkb2VzIik7bGV0IGZsYWdzPWRpcmVjdG9yeS5yZWFkVUludDE2TEUoY3Vyc29yKzgpLG1ldGhvZD1kaXJlY3RvcnkucmVhZFVJbnQxNkxFKGN1cnNvcisxMCksY29tcHJlc3NlZFNpemU9ZGlyZWN0b3J5LnJlYWRVSW50MzJMRShjdXJzb3IrMjApLHVuY29tcHJlc3NlZFNpemU9ZGlyZWN0b3J5LnJlYWRVSW50MzJMRShjdXJzb3IrMjQpLG5hbWVMZW5ndGg9ZGlyZWN0b3J5LnJlYWRVSW50MTZMRShjdXJzb3IrMjgpLGV4dHJhTGVuZ3RoPWRpcmVjdG9yeS5yZWFkVUludDE2TEUoY3Vyc29yKzMwKSxjb21tZW50TGVuZ3RoPWRpcmVjdG9yeS5yZWFkVUludDE2TEUoY3Vyc29yKzMyKSxsb2NhbD1kaXJlY3RvcnkucmVhZFVJbnQzMkxFKGN1cnNvcis0MiksbmFtZT1kaXJlY3RvcnkudG9TdHJpbmcoInV0ZjgiLGN1cnNvcis0NixjdXJzb3IrNDYrbmFtZUxlbmd0aCk7aWYoY3Vyc29yKz00NituYW1lTGVuZ3RoK2V4dHJhTGVuZ3RoK2NvbW1lbnRMZW5ndGgsbmFtZS5lbmRzV2l0aCgiLyIpKWNvbnRpbnVlO2lmKDEmZmxhZ3MpdGhyb3cgRXJyb3IoYCR7bmFtZX0gaXMgZW5jcnlwdGVkLCB3aGljaCB0aGlzIHJlYWRlciBkb2VzIG5vdCByZWFkYCk7aWYoMHhmZmZmZmZmZj09PWNvbXByZXNzZWRTaXplfHwweGZmZmZmZmZmPT09dW5jb21wcmVzc2VkU2l6ZXx8MHhmZmZmZmZmZj09PWxvY2FsKXRocm93IEVycm9yKGAke25hbWV9IGlzIGEgemlwNjQgZW50cnksIHdoaWNoIHRoaXMgcmVhZGVyIGRvZXMgbm90IHJlYWRgKTtsZXQgd3JpdHRlbj1qb2luKHRhcmdldCxuYW1lKTtpZighd3JpdHRlbi5zdGFydHNXaXRoKHdoZXJlKSl0aHJvdyBFcnJvcihgJHtuYW1lfSB3b3VsZCBiZSB1bnBhY2tlZCBvdXRzaWRlICR7dGFyZ2V0fWApO2lmKDAhPT1tZXRob2QmJjghPT1tZXRob2QpdGhyb3cgRXJyb3IoYCR7bmFtZX0gaXMgY29tcHJlc3NlZCB3aXRoIG1ldGhvZCAke21ldGhvZH0sIHdoaWNoIHRoaXMgcmVhZGVyIGRvZXMgbm90IHJlYWRgKTtpZihta2RpclN5bmMoam9pbih3cml0dGVuLCIuLiIpLHtyZWN1cnNpdmU6ITB9KSwwPT09Y29tcHJlc3NlZFNpemUpe3dyaXRlRmlsZVN5bmMod3JpdHRlbiwiIik7Y29udGludWV9bGV0IGhlYWRlcj1yZWFkQXQoZmQsbG9jYWwsMzApLGZyb209bG9jYWwrMzAraGVhZGVyLnJlYWRVSW50MTZMRSgyNikraGVhZGVyLnJlYWRVSW50MTZMRSgyOCkscGFja2VkPWNyZWF0ZVJlYWRTdHJlYW0oYXJjaGl2ZSx7c3RhcnQ6ZnJvbSxlbmQ6ZnJvbStjb21wcmVzc2VkU2l6ZS0xfSk7MD09PW1ldGhvZD9hd2FpdCBwaXBlbGluZShwYWNrZWQsY3JlYXRlV3JpdGVTdHJlYW0od3JpdHRlbikpOmF3YWl0IHBpcGVsaW5lKHBhY2tlZCxjcmVhdGVJbmZsYXRlUmF3KCksY3JlYXRlV3JpdGVTdHJlYW0od3JpdHRlbikpfX1maW5hbGx5e2Nsb3NlU3luYyhmZCl9fTtleHBvcnQgY29uc3QgbGlua0F0PXRhcmdldD0+e2V4aXN0c1N5bmMoam9pbih0YXJnZXQsTElOS19TQ1JJUFQpKSYmZXhlY0ZpbGVTeW5jKHByb2Nlc3MuZXhlY1BhdGgsW0xJTktfU0NSSVBULCJjcmVhdGUiXSx7Y3dkOnRhcmdldCxzdGRpbzoiaW5oZXJpdCJ9KX07ZXhwb3J0IGNvbnN0IHJlbGF0aXZpemVMaW5rcz10YXJnZXQ9PntsZXQgcmV3cml0dGVuPTAsd2Fsaz1kaXJlY3Rvcnk9Pntmb3IobGV0IGVudHJ5IG9mIHJlYWRkaXJTeW5jKGRpcmVjdG9yeSx7d2l0aEZpbGVUeXBlczohMH0pKXtsZXQgcGF0aD1qb2luKGRpcmVjdG9yeSxlbnRyeS5uYW1lKTtpZihlbnRyeS5pc1N5bWJvbGljTGluaygpKXtsZXQgcG9pbnRzQXQ9cmVhZGxpbmtTeW5jKHBhdGgpO2lzQWJzb2x1dGUocG9pbnRzQXQpJiYodW5saW5rU3luYyhwYXRoKSxzeW1saW5rU3luYyhyZWxhdGl2ZShkaXJlY3RvcnkscG9pbnRzQXQpLHBhdGgpLHJld3JpdHRlbisrKX1lbHNlIGVudHJ5LmlzRGlyZWN0b3J5KCkmJndhbGsocGF0aCl9fTtyZXR1cm4gd2Fsayh0YXJnZXQpLHJld3JpdHRlbn07ZXhwb3J0IGNvbnN0IEZSQU1FV09SS19MSU5LX1BBQ0tBR0VTPVsiQGZlYXNpYmxlb25lL2Jsb25nIiwiQGZlYXNpYmxlb25lL2Jsb25nLWZuIl07bGV0IHJlYWRKc29uRmlsZT1wYXRoPT57dHJ5e3JldHVybiBKU09OLnBhcnNlKHJlYWRGaWxlU3luYyhwYXRoLCJ1dGY4IikpfWNhdGNoe3JldHVybn19O2V4cG9ydCBjb25zdCBpc0ZpbHRlcmVkQXJ0aWZhY3Q9dGFyZ2V0PT57bGV0IG1ldGFkYXRhPXJlYWRKc29uRmlsZShqb2luKHRhcmdldCwiZXh0cmFjdG9yLW1ldGFkYXRhLmpzb24iKSk7aWYoIW1ldGFkYXRhfHwhQXJyYXkuaXNBcnJheShtZXRhZGF0YS5wcm9qZWN0cykpcmV0dXJuITE7bGV0IG5hbWVzPW5ldyBTZXQobWV0YWRhdGEucHJvamVjdHMubWFwKHByb2plY3Q9PnByb2plY3QucHJvamVjdE5hbWUpKTtyZXR1cm4hRlJBTUVXT1JLX0xJTktfUEFDS0FHRVMuc29tZShuYW1lPT5uYW1lcy5oYXMobmFtZSkpfTtleHBvcnQgY29uc3QgbGlua0ZyYW1ld29yaz0odGFyZ2V0LGZyYW1ld29ya1Jvb3Q9cHJvY2Vzcy5lbnZbRlJBTUVXT1JLX1JPT1RfRU5WXXx8REVGQVVMVF9GUkFNRVdPUktfUk9PVCk9PntsZXQgbWV0YWRhdGFQYXRoPWpvaW4oZnJhbWV3b3JrUm9vdCwiZXh0cmFjdG9yLW1ldGFkYXRhLmpzb24iKSxtZXRhZGF0YT1yZWFkSnNvbkZpbGUoam9pbihmcmFtZXdvcmtSb290LCJleHRyYWN0b3ItbWV0YWRhdGEuanNvbiIpKTtpZighbWV0YWRhdGEpdGhyb3cgRXJyb3IoYGZyYW1ld29yayBtZXRhZGF0YSBub3QgZm91bmQgYXQgJHttZXRhZGF0YVBhdGh9OyBzZXQgJHtGUkFNRVdPUktfUk9PVF9FTlZ9IHRvIHRoZSBkZXBsb3llZCBmcmFtZXdvcmsgcm9vdCAoZGVmYXVsdCAke0RFRkFVTFRfRlJBTUVXT1JLX1JPT1R9KWApO2xldCBsaW5rZWQ9W107Zm9yKGxldCBwYWNrYWdlTmFtZSBvZiBGUkFNRVdPUktfTElOS19QQUNLQUdFUyl7bGV0IHByb2plY3Q9bWV0YWRhdGEucHJvamVjdHM/LmZpbmQoaXRlbT0+aXRlbS5wcm9qZWN0TmFtZT09PXBhY2thZ2VOYW1lKTtpZighcHJvamVjdD8ucGF0aCl0aHJvdyBFcnJvcihgZnJhbWV3b3JrIG1ldGFkYXRhIGF0ICR7bWV0YWRhdGFQYXRofSBkb2VzIG5vdCBsaXN0ICR7cGFja2FnZU5hbWV9YCk7bGV0IGxpbmtQYXRoPWpvaW4odGFyZ2V0LCJub2RlX21vZHVsZXMiLC4uLnBhY2thZ2VOYW1lLnNwbGl0KCIvIikpO21rZGlyU3luYyhkaXJuYW1lKGxpbmtQYXRoKSx7cmVjdXJzaXZlOiEwfSkscm1TeW5jKGxpbmtQYXRoLHtyZWN1cnNpdmU6ITAsZm9yY2U6ITB9KTtsZXQgc291cmNlPWpvaW4oZnJhbWV3b3JrUm9vdCxwcm9qZWN0LnBhdGgpO3N5bWxpbmtTeW5jKHNvdXJjZSxsaW5rUGF0aCksbGlua2VkLnB1c2goYCR7cGFja2FnZU5hbWV9IC0+ICR7c291cmNlfWApfXJldHVybiBsaW5rZWR9O2V4cG9ydCBjb25zdCBjb3B5VHJlZT0oc291cmNlLHRhcmdldCk9Pntmb3IobGV0IGVudHJ5IG9mIHJlYWRkaXJTeW5jKHNvdXJjZSkpe2xldCBmcm9tPWpvaW4oc291cmNlLGVudHJ5KSx0bz1qb2luKHRhcmdldCxlbnRyeSk7c3RhdFN5bmMoZnJvbSkuaXNEaXJlY3RvcnkoKT8obWtkaXJTeW5jKHRvLHtyZWN1cnNpdmU6ITB9KSxjb3B5VHJlZShmcm9tLHRvKSk6Y29weUZpbGVTeW5jKGZyb20sdG8pfX07ZXhwb3J0IGNvbnN0IGRvd25sb2FkPWFzeW5jKHVybCx0byk9PntsZXQgYW5zd2VyPWF3YWl0IGZldGNoKHVybCk7aWYoIWFuc3dlci5va3x8IWFuc3dlci5ib2R5KXRocm93IEVycm9yKGB0aGUgYXJ0aWZhY3QgYXQgJHt1cmx9IGFuc3dlcmVkICR7YW5zd2VyLnN0YXR1c30gJHthbnN3ZXIuc3RhdHVzVGV4dH1gKTtsZXQgYm9keT1hbnN3ZXIuYm9keTthd2FpdCBwaXBlbGluZShSZWFkYWJsZS5mcm9tKGJvZHkpLGNyZWF0ZVdyaXRlU3RyZWFtKHRvKSl9O2V4cG9ydCBjb25zdCBmaWxsQXJ0aWZhY3Q9YXN5bmMgcmVxdWVzdD0+e2xldHtzb3VyY2UsdGFyZ2V0LGtlZXB9PXJlcXVlc3Q7aWYocm1TeW5jKGpvaW4odGFyZ2V0LEFSVElGQUNUX1JFQURZKSx7Zm9yY2U6ITB9KSxybVN5bmModGFyZ2V0LHtyZWN1cnNpdmU6ITAsZm9yY2U6ITB9KSxta2RpclN5bmModGFyZ2V0LHtyZWN1cnNpdmU6ITB9KSxzb3VyY2UucGF0aCljb3B5VHJlZShzb3VyY2UucGF0aCx0YXJnZXQpO2Vsc2UgaWYoc291cmNlLnVybCl7bGV0IGFyY2hpdmU9am9pbih0bXBkaXIoKSxgYmxvbmctYXJ0aWZhY3QtJHtwcm9jZXNzLnBpZH0uemlwYCk7dHJ5e2F3YWl0IGRvd25sb2FkKHNvdXJjZS51cmwsYXJjaGl2ZSksYXdhaXQgdW5wYWNrWmlwKGFyY2hpdmUsdGFyZ2V0KX1maW5hbGx5e3JtU3luYyhhcmNoaXZlLHtmb3JjZTohMH0pfX1lbHNlIHRocm93IEVycm9yKCJ0aGUgYXJ0aWZhY3QgbmFtZXMgbmVpdGhlciBhIHVybCB0byBmZXRjaCBub3IgYSBwYXRoIHRvIHJlYWQiKTtsaW5rQXQodGFyZ2V0KSxyZWxhdGl2aXplTGlua3ModGFyZ2V0KSxpc0ZpbHRlcmVkQXJ0aWZhY3QodGFyZ2V0KSYmbGlua0ZyYW1ld29yayh0YXJnZXQpLHdyaXRlRmlsZVN5bmMoam9pbih0YXJnZXQsQVJUSUZBQ1RfUkVBRFkpLCIiKSx2b2lkIDAhPT1rZWVwJiZrZWVwTmV3ZXN0KGRpcm5hbWUodGFyZ2V0KSxrZWVwKX07ZXhwb3J0IGNvbnN0IGZpbGxBdG9taWNhbGx5PWFzeW5jIHJlcXVlc3Q9PntsZXR7dGFyZ2V0LGtlZXAsLi4uZmlsbH09cmVxdWVzdCxzdGFnaW5nPWpvaW4oZGlybmFtZSh0YXJnZXQpLGAuc3RhZ2luZy0ke2Jhc2VuYW1lKHRhcmdldCl9LSR7cHJvY2Vzcy5waWR9YCk7cm1TeW5jKHN0YWdpbmcse3JlY3Vyc2l2ZTohMCxmb3JjZTohMH0pLG1rZGlyU3luYyhzdGFnaW5nLHtyZWN1cnNpdmU6ITB9KTt0cnl7YXdhaXQgZmlsbEFydGlmYWN0KHsuLi5maWxsLHRhcmdldDpzdGFnaW5nfSkscm1TeW5jKHRhcmdldCx7cmVjdXJzaXZlOiEwLGZvcmNlOiEwfSkscmVuYW1lU3luYyhzdGFnaW5nLHRhcmdldCl9ZmluYWxseXtybVN5bmMoc3RhZ2luZyx7cmVjdXJzaXZlOiEwLGZvcmNlOiEwfSl9dm9pZCAwIT09a2VlcCYma2VlcE5ld2VzdChkaXJuYW1lKHRhcmdldCksa2VlcCl9O2V4cG9ydCBjb25zdCBrZWVwTmV3ZXN0PShyb290LGtlZXApPT57Zm9yKGxldHtuYW1lfW9mIHJlYWRkaXJTeW5jKHJvb3Qse3dpdGhGaWxlVHlwZXM6ITB9KS5maWx0ZXIoZW50cnk9PmVudHJ5LmlzRGlyZWN0b3J5KCkpLm1hcChlbnRyeT0+KHtuYW1lOmVudHJ5Lm5hbWUsYXQ6c3RhdFN5bmMoam9pbihyb290LGVudHJ5Lm5hbWUpKS5tdGltZU1zfSkpLnNvcnQoKGxlZnQscmlnaHQpPT5yaWdodC5hdC1sZWZ0LmF0KS5zbGljZShrZWVwKSlybVN5bmMoam9pbihyb290LG5hbWUpLHtyZWN1cnNpdmU6ITAsZm9yY2U6ITB9KX07ZXhwb3J0IGNvbnN0IGRyb3BTdGFsZVN0YWdpbmc9KHJvb3Qsb2xkZXJUaGFuTXM9MzZlNSk9PntsZXQgbm93PURhdGUubm93KCk7Zm9yKGxldCBlbnRyeSBvZiByZWFkZGlyU3luYyhyb290LHt3aXRoRmlsZVR5cGVzOiEwfSkpZW50cnkuaXNEaXJlY3RvcnkoKSYmZW50cnkubmFtZS5zdGFydHNXaXRoKCIuc3RhZ2luZy0iKSYmKG5vdy1zdGF0U3luYyhqb2luKHJvb3QsZW50cnkubmFtZSkpLm10aW1lTXM8b2xkZXJUaGFuTXN8fHJtU3luYyhqb2luKHJvb3QsZW50cnkubmFtZSkse3JlY3Vyc2l2ZTohMCxmb3JjZTohMH0pKX07ZXhwb3J0IGNvbnN0IGZpbGxGcm9tRW52aXJvbm1lbnQ9YXN5bmMoKT0+e2xldCBlbnY9cHJvY2Vzcy5lbnYscm9vdD1lbnZbRklMTF9FTlYucm9vdF0saWRlbnRpdHk9ZW52W0ZJTExfRU5WLmlkZW50aXR5XSxrZWVwPWVudltGSUxMX0VOVi5rZWVwXTtpZighcm9vdHx8IWlkZW50aXR5fHwha2VlcCl0aHJvdyBFcnJvcihgJHtGSUxMX0VOVi5yb290fSwgJHtGSUxMX0VOVi5pZGVudGl0eX0gYW5kICR7RklMTF9FTlYua2VlcH0gYXJlIGFsbCByZXF1aXJlZGApO2xldCB0YXJnZXQ9am9pbihyb290LGlkZW50aXR5KTtpZihleGlzdHNTeW5jKGpvaW4odGFyZ2V0LEFSVElGQUNUX1JFQURZKSkpcmV0dXJuO2xldCBzdGFnaW5nPWpvaW4ocm9vdCxgLnN0YWdpbmctJHtpZGVudGl0eX1gKTtybVN5bmMoc3RhZ2luZyx7cmVjdXJzaXZlOiEwLGZvcmNlOiEwfSksbWtkaXJTeW5jKHN0YWdpbmcse3JlY3Vyc2l2ZTohMH0pLGF3YWl0IGZpbGxBcnRpZmFjdCh7c291cmNlOmVudltGSUxMX0VOVi5wYXRoXT97cGF0aDplbnZbRklMTF9FTlYucGF0aF19Ont1cmw6ZW52W0ZJTExfRU5WLnVybF0/PyIifSx0YXJnZXQ6c3RhZ2luZyxrZWVwOk51bWJlcihrZWVwKX0pLHJtU3luYyh0YXJnZXQse3JlY3Vyc2l2ZTohMCxmb3JjZTohMH0pLHJlbmFtZVN5bmMoc3RhZ2luZyx0YXJnZXQpLCJmdW5jdGlvbiI9PXR5cGVvZiBwcm9jZXNzLmdldHVpZCYmMD09PXByb2Nlc3MuZ2V0dWlkKCkmJmNob3duVHJlZSh0YXJnZXQsMWUzLDFlMyksZHJvcFN0YWxlU3RhZ2luZyhyb290KX07KCgpPT57bGV0IGVudHJ5PXByb2Nlc3MuYXJndlsxXTtpZighZW50cnkpcmV0dXJuITE7dHJ5e3JldHVybiByZWFscGF0aFN5bmMoZW50cnkpPT09ZmlsZVVSTFRvUGF0aChpbXBvcnQubWV0YS51cmwpfWNhdGNoe3JldHVybiExfX0pKCkmJmF3YWl0IGZpbGxGcm9tRW52aXJvbm1lbnQoKTs=
    kind: ConfigMap
    metadata:
      labels:
        app.kubernetes.io/managed-by: blong-kustomize
        app.kubernetes.io/name: blong-suite
        app.kubernetes.io/part-of: blong-suite
        app.kubernetes.io/version: 1.0.0
        blong.feasible.one/spec-hash: a3f666cd8b986bf4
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
        blong.feasible.one/spec-hash: 11b32516a77ee209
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
          annotations:
            prometheus.io/path: /metrics
            prometheus.io/port: "8091"
            prometheus.io/scrape: "true"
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
                - --kustomize.error
                - --kustomize.lukaot
                - --kustomize.adapter
                - --srv.orchestrator
                - --browser.serverConfig
                - --browser.gateway
                - --srv.lukaot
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
                httpGet:
                  path: /healthz
                  port: rpc
                initialDelaySeconds: 3
                periodSeconds: 10
              name: blong
              ports:
                - containerPort: 8091
                  name: rpc
                  protocol: TCP
                - containerPort: 8080
                  name: http
                  protocol: TCP
              readinessProbe:
                failureThreshold: 3
                httpGet:
                  path: /readyz
                  port: rpc
                initialDelaySeconds: 2
                periodSeconds: 5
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
