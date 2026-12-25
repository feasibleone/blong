import { validationHandlers } from '@feasibleone/blong'
import { Type, type Static } from 'typebox'

type Auth = Static<typeof Auth>
const Auth = Type.Object({
  actorId: Type.Optional(Type.Union([Type.String(), Type.Number()])),
  sessionId: Type.Optional(Type.String()),
  auditId: Type.Optional(Type.String()),
  actions: Type.Optional(Type.Array(Type.String()))
})

type subjectAge = Static<typeof subjectAge>
const subjectAge = Type.Function(
  [
    Type.Object({
      birthDate: Type.String({ description: 'Birth Date' })
    })
  ],
  Type.Object({
    age: Type.Number({ description: 'Age in years' })
  }),
  { description: 'Calculate age' }
)

type subjectHello = Static<typeof subjectHello>
const subjectHello = Type.Function(
  [Type.Object({})],
  Type.Object({
    hello: Auth
  })
)

type subjectNumberSum = Static<typeof subjectNumberSum>
const subjectNumberSum = Type.Function(
  [Type.Array(Type.Number())],
  Type.Number()
)

export default validationHandlers({
  subjectAge,
  subjectHello,
  subjectNumberSum
})

declare module '@feasibleone/blong' {
  interface ISchema {
    subjectAge(
      params: Parameters<subjectAge>[0],
      $meta: IMeta
    ): ReturnType<subjectAge>
    subjectHello(
      params: Parameters<subjectHello>[0],
      $meta: IMeta
    ): ReturnType<subjectHello>
    subjectNumberSum(
      params: Parameters<subjectNumberSum>[0],
      $meta: IMeta
    ): ReturnType<subjectNumberSum>
  }
}
